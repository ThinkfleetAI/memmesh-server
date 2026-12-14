#!/usr/bin/env node
// @ts-check
"use strict";

/**
 * MemMesh Edge — LLM-gateway proxy.
 *
 * Sits between a host (Claude Code / Cursor / your app) and the LLM. It forwards
 * every request to the upstream model API and streams the response straight back
 * UNCHANGED — never adding latency to the conversation. In parallel it tees each
 * COMPLETED turn (user text + assembled assistant reply) into the memory engine
 * so the conversation is remembered, without the agent ever calling `observe`.
 *
 * Two planes (see docs/mesh-router-runbook.md §12):
 *   • Data plane   — this proxy + the engine, in the customer's VPC. Conversation
 *                    content never leaves.
 *   • Control plane— phones home COUNTS ONLY (turns ingested) to the SaaS for
 *                    metering. Never content.
 *
 * Defaults to the Anthropic Messages API and parses its SSE event shapes
 * (message_start → content_block_delta/text_delta → message_stop). Zero
 * dependencies — Node stdlib only.
 */

import http from "node:http";
import { Buffer } from "node:buffer";

const PORT = Number(process.env.PORT || 8787);
const UPSTREAM = (process.env.MEMMESH_UPSTREAM || "https://api.anthropic.com").replace(/\/$/, "");
// The engine ingest endpoint (observe). Turns are POSTed here. If unset, the
// proxy still forwards traffic but only logs what it *would* have ingested.
const INGEST_URL = process.env.MEMMESH_INGEST_URL || "";
const API_KEY = process.env.MEMMESH_API_KEY || "";
const PROJECT_ID = process.env.MEMMESH_PROJECT_ID || "default";
// Control plane: usage counts (not content) are POSTed here on an interval.
const CONTROL_PLANE_URL = process.env.MEMMESH_CONTROL_PLANE_URL || "";
const REPORT_INTERVAL_MS = Number(process.env.MEMMESH_REPORT_INTERVAL_MS || 60_000);

function log(msg) {
  process.stderr.write(`memmesh-proxy: ${msg}\n`);
}

// ── durable-ish turn queue ────────────────────────────────────────────────
// In-memory for the reference impl; MR-7b swaps this for an on-disk/SQLite queue
// so a crash doesn't drop turns. Extraction is far heavier than ingestion, so
// the queue is what decouples the two and provides backpressure.
const queue = [];
let ingestedCount = 0;
let draining = false;

function enqueueTurn(turn) {
  queue.push(turn);
  drain();
}

async function drain() {
  if (draining) return;
  draining = true;
  while (queue.length) {
    const turn = queue[0];
    try {
      await ingest(turn);
      ingestedCount++;
      queue.shift();
    } catch (err) {
      log(`ingest failed (will retry): ${err.message}`);
      await new Promise((r) => setTimeout(r, 2000)); // simple backoff
    }
  }
  draining = false;
}

async function ingest(turn) {
  if (!INGEST_URL) {
    log(`[dry-run] would observe turn (${turn.text.length} chars, session=${turn.sessionId})`);
    return;
  }
  const res = await fetch(INGEST_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(API_KEY ? { authorization: `Bearer ${API_KEY}` } : {}),
    },
    body: JSON.stringify({
      subject: { kind: "session", externalId: turn.sessionId },
      content: turn.text,
      // When the turn actually happened, stamped at enqueue time — not when
      // this request finally lands. The retry queue backs off and can hold a
      // turn for a while, so without this the engine would date the turn to
      // whenever delivery succeeded and behavior mining would bucket it there.
      occurredAt: turn.occurredAt,
      metadata: { projectId: PROJECT_ID, source: "memmesh-proxy" },
    }),
  });
  if (!res.ok) throw new Error(`ingest HTTP ${res.status}`);
}

// ── control-plane phone-home (COUNTS ONLY) ────────────────────────────────
function startReporter() {
  if (!CONTROL_PLANE_URL) return;
  setInterval(async () => {
    const payload = {
      project_id: PROJECT_ID,
      // Metadata only — never content. This is the billing/metering signal.
      metrics: { turns_ingested: ingestedCount, queue_depth: queue.length },
      // stamped server-side; sending a client clock is fine for counts.
    };
    try {
      const res = await fetch(CONTROL_PLANE_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(API_KEY ? { authorization: `Bearer ${API_KEY}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      if (!res.ok) log(`phone-home HTTP ${res.status}`);
    } catch (err) {
      log(`phone-home failed: ${err.message}`);
    }
  }, REPORT_INTERVAL_MS).unref();
}

// ── SSE tee: reconstruct the assistant reply from Anthropic stream events ──
function makeSseAccumulator() {
  let buf = "";
  let text = "";
  let done = false;
  return {
    push(chunk) {
      buf += chunk;
      // SSE frames are separated by a blank line.
      let idx;
      while ((idx = buf.indexOf("\n\n")) !== -1) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        for (const line of frame.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (!data || data === "[DONE]") continue;
          let ev;
          try {
            ev = JSON.parse(data);
          } catch {
            continue;
          }
          // Anthropic Messages streaming shapes.
          if (ev.type === "content_block_delta" && ev.delta?.type === "text_delta") {
            text += ev.delta.text || "";
          } else if (ev.type === "message_stop") {
            done = true;
          }
        }
      }
    },
    get text() {
      return text;
    },
    get done() {
      return done;
    },
  };
}

/** Pull the user's text out of an Anthropic Messages request body. */
function userTextFromRequest(bodyStr) {
  try {
    const body = JSON.parse(bodyStr);
    const msgs = Array.isArray(body.messages) ? body.messages : [];
    const parts = [];
    for (const m of msgs) {
      if (m.role !== "user") continue;
      if (typeof m.content === "string") parts.push(m.content);
      else if (Array.isArray(m.content)) {
        for (const c of m.content) if (c.type === "text" && c.text) parts.push(c.text);
      }
    }
    return parts.join("\n");
  } catch {
    return "";
  }
}

// ── the proxy ─────────────────────────────────────────────────────────────
const server = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", async () => {
    const reqBody = Buffer.concat(chunks);
    const sessionId =
      req.headers["x-memmesh-session"] || req.headers["x-session-id"] || "adhoc";

    // Forward upstream, preserving method/path/headers.
    const url = `${UPSTREAM}${req.url}`;
    const fwdHeaders = { ...req.headers };
    delete fwdHeaders.host; // let fetch set it for the upstream host
    delete fwdHeaders["content-length"];

    let upstream;
    try {
      upstream = await fetch(url, {
        method: req.method,
        headers: fwdHeaders,
        body: ["GET", "HEAD"].includes(req.method) ? undefined : reqBody,
      });
    } catch (err) {
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: `upstream unreachable: ${err.message}` }));
      return;
    }

    // Mirror status + headers back to the client.
    const respHeaders = {};
    upstream.headers.forEach((v, k) => (respHeaders[k] = v));
    res.writeHead(upstream.status, respHeaders);

    const isSse = (upstream.headers.get("content-type") || "").includes("text/event-stream");
    const userText = userTextFromRequest(reqBody.toString("utf8"));

    if (upstream.body && isSse) {
      // Streamed response: pass bytes through untouched, tee into the accumulator.
      const acc = makeSseAccumulator();
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value)); // client sees the stream verbatim
        acc.push(decoder.decode(value, { stream: true }));
      }
      res.end();
      teeTurn(sessionId, userText, acc.text);
    } else {
      // Non-streamed: buffer, forward, and extract assistant text if JSON.
      const bodyBuf = Buffer.from(await upstream.arrayBuffer());
      res.end(bodyBuf);
      let assistantText = "";
      try {
        const j = JSON.parse(bodyBuf.toString("utf8"));
        if (Array.isArray(j.content))
          assistantText = j.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      } catch {
        /* not JSON — skip */
      }
      teeTurn(sessionId, userText, assistantText);
    }
  });
});

function teeTurn(sessionId, userText, assistantText) {
  const text = [userText && `User: ${userText}`, assistantText && `Assistant: ${assistantText}`]
    .filter(Boolean)
    .join("\n");
  if (!text) return;
  enqueueTurn({ sessionId, text, occurredAt: new Date().toISOString() });
}

server.listen(PORT, () => {
  log(`listening on :${PORT} → upstream ${UPSTREAM}`);
  log(INGEST_URL ? `ingesting turns to ${INGEST_URL}` : "ingest URL unset — dry-run (turns logged, not sent)");
  if (CONTROL_PLANE_URL) log(`phoning home counts to ${CONTROL_PLANE_URL} every ${REPORT_INTERVAL_MS}ms`);
  startReporter();
});

# @thinkfleet/memmesh-proxy — MemMesh Edge

An LLM-gateway proxy that gives your agents **memory of the whole conversation**
without them ever calling `observe`, and that can run **inside your own network**
(the enterprise "MemMesh Edge" deployment).

```bash
MEMMESH_INGEST_URL=https://engine.internal/api/v1/projects/proj_x/memory \
MEMMESH_API_KEY=sk-... \
npx @thinkfleet/memmesh-proxy
# → listening on :8787, forwarding to https://api.anthropic.com
```

Point your host at it (e.g. `ANTHROPIC_BASE_URL=http://localhost:8787`). Every
request is forwarded to the model and streamed back **unchanged**; each completed
turn is teed into the memory engine.

## How it works

- **Forwards** `POST /v1/messages` (and any path) to `MEMMESH_UPSTREAM`, streaming
  the response back verbatim — no added latency.
- **Tees** each completed turn: parses the Anthropic SSE stream
  (`content_block_delta`/`text_delta` … `message_stop`) to reconstruct the
  assistant reply, pairs it with the user text, and enqueues it.
- **Ingests** turns to the engine (`observe`) from a background queue with retry —
  so extraction never blocks the conversation.
- **Phones home counts only** (turns ingested, queue depth) to the control plane
  for metering. **Never conversation content.**

## Two planes

| Plane | Where it runs | Sees content? |
| --- | --- | --- |
| **Data** (this proxy + engine) | Your VPC / on-prem | Yes — stays local |
| **Control** (SaaS) | MemMesh | No — counts only |

## Config

| Var | Purpose | Default |
| --- | --- | --- |
| `PORT` | Listen port | `8787` |
| `MEMMESH_UPSTREAM` | Model API base URL | `https://api.anthropic.com` |
| `MEMMESH_INGEST_URL` | Engine `observe` endpoint (unset ⇒ dry-run) | — |
| `MEMMESH_API_KEY` | Bearer for ingest + phone-home | — |
| `MEMMESH_PROJECT_ID` | Project/tenant the turns belong to | `default` |
| `MEMMESH_CONTROL_PLANE_URL` | Where usage counts are POSTed | — (disabled) |
| `MEMMESH_REPORT_INTERVAL_MS` | Phone-home cadence | `60000` |

Session binding: pass `X-MemMesh-Session: <id>` from the host so turns land in the
right memory scope; otherwise they're grouped under `adhoc`.

## Status / reference implementation

> ⚠️ This is the **reference** (MR-7b in
> [`docs/mesh-router-runbook.md`](../../docs/mesh-router-runbook.md)). Before
> production: swap the in-memory queue for a durable on-disk/SQLite queue,
> debounce extraction, add the phone-home signing/mTLS + egress allowlist, and
> the air-gapped license/usage export (MR-8). Provider default is Anthropic; an
> OpenAI-compatible request/response adapter is a follow-up.

#!/usr/bin/env node
"use strict";

/**
 * @memmesh/cli — the `npx @memmesh/cli install` shim.
 *
 * This package is a THIN wrapper. It does not implement memory — it locates the
 * real `thinkfleet-memory` engine binary and hands the command off to it. That
 * binary is what writes the MCP config into Claude Code / Cursor / Codex and
 * runs the local (stdio) memory server.
 *
 * Binary resolution order:
 *   1. $THINKFLEET_BINARY                    (explicit override — absolute path)
 *   2. `thinkfleet-memory` / `thinkfleet` on $PATH
 *   3. cached download at ~/.thinkfleet-memory/bin/<version>/thinkfleet-memory
 *   4. download from $MEMMESH_RELEASE_BASE (or the default release base) for the
 *      current platform+arch, cache it, then exec
 *   5. otherwise: print actionable guidance and exit non-zero
 *
 * No third-party dependencies — Node stdlib only, so `npx` is instant.
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const https = require("node:https");

// Pin the engine version this shim targets. Bump in lockstep with releases.
const ENGINE_VERSION = process.env.MEMMESH_ENGINE_VERSION || "0.1.0";
// Where prebuilt engine binaries are published. Set once the release channel
// exists (GitHub Releases asset base or an S3/CloudFront prefix).
const RELEASE_BASE =
  process.env.MEMMESH_RELEASE_BASE ||
  "https://downloads.memmesh.ai/thinkfleet-memory";
const HOME_DIR = path.join(os.homedir(), ".thinkfleet-memory");
const BIN_CACHE = path.join(HOME_DIR, "bin", ENGINE_VERSION);

const BINARY_NAMES = ["thinkfleet-memory", "thinkfleet"];

function log(msg) {
  process.stderr.write(`memmesh: ${msg}\n`);
}

function die(msg, code = 1) {
  process.stderr.write(`\nmemmesh: ${msg}\n`);
  process.exit(code);
}

/** platform+arch slug used in release asset names, e.g. "darwin-arm64". */
function platformSlug() {
  const p = process.platform; // darwin | linux | win32
  const a = process.arch; // arm64 | x64
  return `${p}-${a}`;
}

function binaryFileName() {
  return process.platform === "win32"
    ? "thinkfleet-memory.exe"
    : "thinkfleet-memory";
}

/** Look for the engine binary on $PATH (cross-platform). */
function findOnPath() {
  const which = process.platform === "win32" ? "where" : "which";
  for (const name of BINARY_NAMES) {
    const r = spawnSync(which, [name], { encoding: "utf8" });
    if (r.status === 0 && r.stdout) {
      const first = r.stdout.split(/\r?\n/).find(Boolean);
      if (first && fs.existsSync(first.trim())) return first.trim();
    }
  }
  return null;
}

/** Resolve the engine binary via override → PATH → cache. Returns path or null. */
function resolveExisting() {
  const override = process.env.THINKFLEET_BINARY;
  if (override) {
    if (fs.existsSync(override)) return override;
    die(`THINKFLEET_BINARY is set to "${override}" but that file does not exist.`);
  }

  const onPath = findOnPath();
  if (onPath) return onPath;

  const cached = path.join(BIN_CACHE, binaryFileName());
  if (fs.existsSync(cached)) return cached;

  return null;
}

/** Follow redirects and stream a URL to a file. */
function download(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error("too many redirects"));
    https
      .get(url, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return resolve(download(res.headers.location, dest, redirects + 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        const tmp = `${dest}.download`;
        const out = fs.createWriteStream(tmp);
        res.pipe(out);
        out.on("finish", () => out.close(() => {
          fs.renameSync(tmp, dest);
          resolve(dest);
        }));
        out.on("error", reject);
      })
      .on("error", reject);
  });
}

/** Download the engine binary for this platform into the cache. */
async function fetchBinary() {
  const asset = `${RELEASE_BASE}/${ENGINE_VERSION}/thinkfleet-memory-${platformSlug()}${
    process.platform === "win32" ? ".exe" : ""
  }`;
  const dest = path.join(BIN_CACHE, binaryFileName());
  log(`downloading engine ${ENGINE_VERSION} for ${platformSlug()}…`);
  try {
    await download(asset, dest);
  } catch (err) {
    die(
      [
        `could not download the MemMesh engine binary.`,
        `  tried: ${asset}`,
        `  reason: ${err.message}`,
        ``,
        `Fixes:`,
        `  • Install the engine yourself and re-run, or`,
        `  • set THINKFLEET_BINARY=/path/to/thinkfleet-memory, or`,
        `  • set MEMMESH_RELEASE_BASE to a reachable release prefix.`,
      ].join("\n")
    );
  }
  if (process.platform !== "win32") fs.chmodSync(dest, 0o755);
  return dest;
}

async function resolveBinary() {
  return resolveExisting() || (await fetchBinary());
}

async function main() {
  // Default to `install` when invoked bare (`npx @memmesh/cli`).
  const args = process.argv.slice(2);
  if (args.length === 0) args.push("install");

  // `--version` short-circuits without needing the engine.
  if (args[0] === "--version" || args[0] === "-v") {
    const pkg = require(path.join(__dirname, "..", "package.json"));
    process.stdout.write(`${pkg.version} (engine ${ENGINE_VERSION})\n`);
    return;
  }

  const binary = await resolveBinary();
  log(`using engine at ${binary}`);

  // Hand the whole command line to the engine binary. `install` writes the MCP
  // config; other subcommands (mcp, serve, …) pass straight through.
  const child = spawn(binary, args, { stdio: "inherit" });
  child.on("exit", (code, signal) => {
    if (signal) process.kill(process.pid, signal);
    else process.exit(code ?? 0);
  });
  child.on("error", (err) =>
    die(`failed to run the engine binary: ${err.message}`)
  );
}

main().catch((err) => die(err && err.stack ? err.stack : String(err)));

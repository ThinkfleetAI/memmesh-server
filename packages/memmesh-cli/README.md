# @memmesh/cli

The one-command installer for **MemMesh** memory.

```bash
npx @memmesh/cli install
```

Wires MemMesh into Claude Code, Cursor, and Codex over MCP, then runs the local
memory server. Your agent remembers across sessions — and predicts what's next.

## What this package is

A **thin shim**. It does not implement memory; it locates the real
`thinkfleet-memory` engine binary and hands the command off to it (the engine
writes the MCP config and runs the local stdio server). Node stdlib only — no
dependencies, so `npx` is instant.

## Binary resolution

The shim finds the engine binary in this order:

1. `$THINKFLEET_BINARY` — explicit absolute path (override).
2. `thinkfleet-memory` / `thinkfleet` on your `$PATH`.
3. A cached download at `~/.thinkfleet-memory/bin/<version>/`.
4. A download from `$MEMMESH_RELEASE_BASE` for your platform+arch.
5. Otherwise it prints guidance and exits non-zero.

## Environment

| Var | Purpose | Default |
| --- | --- | --- |
| `THINKFLEET_BINARY` | Absolute path to an engine binary (skips download) | — |
| `MEMMESH_ENGINE_VERSION` | Engine version the shim targets | `0.1.0` |
| `MEMMESH_RELEASE_BASE` | Base URL for prebuilt engine binaries | `https://downloads.memmesh.ai/thinkfleet-memory` |

## Status / prerequisite

> ⚠️ **The release channel is not live yet.** Until prebuilt `thinkfleet-memory`
> binaries are published at `MEMMESH_RELEASE_BASE`
> (`<base>/<version>/thinkfleet-memory-<platform>-<arch>`), download resolution
> will fail — use `THINKFLEET_BINARY` or a `$PATH` install in the meantime. The
> desktop app builds this binary via `scripts/build-memory-engine.sh`; wiring a
> public release of it is the one remaining step to make `npx` self-serve. See
> [`docs/mesh-router-runbook.md`](../../docs/mesh-router-runbook.md).

## Local model vs hosted Mesh Router

`npx @memmesh/cli install` sets up the **local, on-device** model (private
by default, single user, stdio). The **hosted Mesh Router** (multi-tenant remote
MCP endpoint with per-project bearer auth) is a separate build — see the runbook.

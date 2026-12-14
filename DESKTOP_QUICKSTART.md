# ThinkFleet Memory — Desktop / Editor Quickstart

Try the memory engine from Claude Code, Cursor, Codex, OpenClaw, or
Hermes in under a minute. This guide uses the **hosted QA SaaS** as
the engine endpoint so you don't need to run anything locally.

## 1. Get an API key

From the SaaS:

1. Sign in at http://localhost:3000
2. Open your project → **API Keys** (or `/api-keys`)
3. Create a new key with `READ_MEMORY` + `WRITE_MEMORY` permissions

Or, if you're a platform admin and want to gate a *desktop* install
behind a real license key (not just an API key):

1. Open **Platform → Licenses** (`/platform/license`)
2. Click **Issue new key** with environment `desktop`
3. Save the raw key — it's only shown once

## 2. Install the CLI

```bash
cd memory-thinkfleet
cargo install --path crates/thinkfleet-install
```

This puts the `thinkfleet` binary on your PATH.

## 3. Wire your editor

Pick your tool:

```bash
# Claude Code
thinkfleet install --target claude-code \
  --endpoint http://localhost:3000 \
  --token YOUR_API_KEY \
  --project-id YOUR_PROJECT_ID

# Cursor
thinkfleet install --target cursor \
  --endpoint http://localhost:3000 \
  --token YOUR_API_KEY \
  --project-id YOUR_PROJECT_ID

# Codex
thinkfleet install --target codex --endpoint ... --token ...

# OpenClaw
thinkfleet install --target openclaw --endpoint ... --token ...

# Hermes
thinkfleet install --target hermes --endpoint ... --token ...
```

Each command writes the MCP server entry to the right config file
for that tool (`~/.claude.json`, `~/.cursor/mcp.json`,
`~/.config/codex/config.toml`, etc.). **Restart your editor** to
pick up the new server.

## 4. Use it

In your editor's chat, ask:

- *"What rules do we have for refunds?"* → searches your project memories
- *"Remember that the EU region requires data residency in eu-west-1."* → writes a new memory
- *"Show me predictions for contact `sarah-pizza`."* → calls Lattice predict

The full tool set is whatever your project's MCP server exposes via
`GET /v1/projects/:projectId/mcp-server/`.

## Going local (no SaaS dependency)

For now, "local" means: run the same engine binary against a local
Postgres. A SQLite-only single-binary desktop runtime is on the
roadmap (Phase 8).

```bash
# 1. Start local Postgres
docker run -d --name memory-pg -p 5432:5432 \
  -e POSTGRES_PASSWORD=local -e POSTGRES_DB=memory postgres:16

# 2. Set your license token (from /platform/license issuance)
export MEMORY_LICENSE_TOKEN=eyJ...

# 3. Run the engine
DATABASE_URL=postgres://postgres:local@localhost/memory \
  MEMORY_LICENSE_MODE=single \
  cargo run -p memory-retrieve

# 4. Wire your editor to the local instance
thinkfleet install --target claude-code \
  --endpoint http://localhost:3000 \
  --token YOUR_LICENSE_TOKEN
```

## Uninstall

```bash
thinkfleet uninstall --target claude-code
```

## Troubleshooting

- **"x-platform-id metadata is required"**: the token you're using
  isn't bound to a platform. Either use an API key from the SaaS
  (which carries platform/project automatically), or set
  `X-Platform-Id` explicitly via `--project-id` on a license token.
- **"memory cap reached"**: your platform's `memory_cap` is at its
  limit. Bump the cap in **Platform → Licenses → Platform Plans**,
  or delete old memories.
- **`thinkfleet print --target X`** shows you what config would be
  written without actually writing it — useful when integrating
  with a tool we don't natively support yet.

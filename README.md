<div align="center">

<img src="packages/marketing/public/glyph.png" alt="MemMesh" width="96" height="96" />

# MemMesh

### Memory that predicts — for your AI agents.

Persistent, hierarchical memory shared across every AI tool you run. MemMesh
remembers what matters, retrieves it in a fraction of the tokens, and predicts
what an agent will need next.

[![License](https://img.shields.io/badge/license-MIT%20core%20%2B%20Elastic--2.0-2ea44f)](LICENSING.md)
[![Built on Activepieces](https://img.shields.io/badge/built%20on-Activepieces-6e41e2)](https://www.activepieces.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-blueviolet)](CONTRIBUTING.md)

<br/>

<img src="packages/marketing/app/opengraph-image.png" alt="MemMesh — memory that predicts, for your AI agents" width="760" />

</div>

---

## Why MemMesh

Most memory systems buy accuracy by flooding the context window. MemMesh scores
**higher** on the LOCOMO long-conversation benchmark while feeding the model
**13× fewer tokens** — because it retrieves a small, scoped, relevant slice of
the memory graph instead of dumping everything.

<div align="center">
<img src="packages/marketing/public/benchmarks/locomo_vs_mem0.png" alt="MemMesh beats Mem0 on LOCOMO: 76.6 vs 66.9" width="48%" />
<img src="packages/marketing/public/benchmarks/tokens_13x.png" alt="13x fewer tokens per query: 522 vs 7,000" width="48%" />
</div>

<div align="center"><sub>Reproduce these numbers: <a href="https://github.com/ThinkfleetAI/memmesh-benchmarks">ThinkfleetAI/memmesh-benchmarks</a></sub></div>

## What it does

- **Hierarchical, scoped memory.** Memory is a graph of canonical entities
  (subjects) with scope and inheritance — user, team, project, org — so
  retrieval returns what's relevant to *this* context, not everything.
- **Token-budgeted injection.** Retrieval is sized to a budget; you get the
  signal without paying for the whole history.
- **Predictive recall.** MemMesh anticipates what an agent will need next and
  prefetches it, instead of waiting for a lookup.
- **Shared across every tool.** One memory layer behind Claude, Cursor, your own
  agents, and anything that speaks the MCP or REST API.
- **Feedback-driven quality.** Memories are scored and consolidated over time so
  the graph gets sharper, not noisier.

## Quick start

MemMesh is built on [Activepieces](https://www.activepieces.com) and runs with
Docker Compose:

```sh
cp .env.example .env     # configure
docker compose up -d     # http://localhost:3000
```

See [`packages/docs`](packages/docs) for the API reference (memory API,
knowledge graph, behaviors, compliance) and self-hosting guide.

## SDKs

Connect from your language of choice:

| Language | Repository |
|----------|------------|
| Python | [memmesh-python](https://github.com/ThinkfleetAI/memmesh-python) |
| TypeScript / JS | [thinkfleet-memory-sdk](https://github.com/ThinkfleetAI/thinkfleet-memory-sdk) |
| Go | [memmesh-go](https://github.com/ThinkfleetAI/memmesh-go) |
| Rust | [memmesh-rust](https://github.com/ThinkfleetAI/memmesh-rust) |
| .NET | [memmesh-dotnet](https://github.com/ThinkfleetAI/memmesh-dotnet) |

Examples: [memmesh-examples](https://github.com/ThinkfleetAI/memmesh-examples) ·
Benchmarks: [memmesh-benchmarks](https://github.com/ThinkfleetAI/memmesh-benchmarks)

## License

MemMesh is **open core**, built on Activepieces. The platform is **MIT** (Expat);
MemMesh's own commercial-core directories — license issuance/verification and
memory plan entitlements/caps — are **source-available under the Elastic License
2.0**. See **[LICENSING.md](LICENSING.md)**. You can read, use, modify and
self-host everything for free; you may not offer the Elastic-licensed parts as a
competing managed service or circumvent the license-key functionality.

## Contributing & security

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Please report
vulnerabilities privately per [SECURITY.md](SECURITY.md), never in a public issue.

<div align="center">
<br/>
<sub>Built by <a href="https://github.com/ThinkfleetAI">ThinkFleet</a> · Derived from <a href="https://www.activepieces.com">Activepieces</a> · MIT core + Elastic License 2.0</sub>
</div>

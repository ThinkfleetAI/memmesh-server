# Licensing

MemMesh is **open core**, built on [Activepieces](https://www.activepieces.com).
Most of the codebase is free and open; a small set of MemMesh's own
commercial-core directories are **source-available** under the Elastic License
2.0.

## What license applies where

| Area | License | What it is |
|------|---------|------------|
| The Activepieces-derived platform and MemMesh features not listed below | **MIT (Expat)** | The workflow engine, UI, pieces, memory graph, and shared libraries. Governed by the root [`LICENSE`](LICENSE), which preserves the Activepieces copyright. |
| `packages/server/api/src/app/license/**` | **Elastic License 2.0** | MemMesh license issuance, signing, and verification. |
| `packages/server/api/src/app/chatbot/agent-memory/billing/**` | **Elastic License 2.0** | Memory plan entitlements, usage caps, and quota enforcement (subjects / predictions / events). |

Each Elastic-licensed directory carries its own `LICENSE` file; the
Elastic-licensed source files also carry a header. The root `LICENSE` (MIT, with
the Activepieces enterprise carve-out) governs everything else.

## Why this split

This follows the Activepieces model: the platform stays permissively licensed
(MIT) so anyone can run, learn from, and contribute to it, while the directories
that enforce MemMesh's commercial plans are source-available. You may read, use,
modify, and self-host the Elastic-licensed code for free; you may **not** offer
it to third parties as a hosted or managed service that exposes a substantial
set of its features, and you may **not** circumvent the license-key
functionality. See [`licenses/ELASTIC-LICENSE-2.0.txt`](licenses/ELASTIC-LICENSE-2.0.txt).

The copyright holder (ThinkFleet) retains all rights in MemMesh's own code and
may offer it under separate commercial terms; the public licenses here govern
only what others may do.

## Attribution

MemMesh is derived from Activepieces (Copyright © 2020-2024 Activepieces Inc.).
The Activepieces copyright and MIT terms are preserved in `LICENSE` and `NOTICE`
as required.

## Contributing

Contributions are accepted under the license of the directory they touch (MIT or
Elastic License 2.0). By contributing you agree your contribution is licensed on
those terms and sign off under the Developer Certificate of Origin.

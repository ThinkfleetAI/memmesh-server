/**
 * The pgvector extension bundle for PGlite (`@electric-sql/pglite/vector`).
 * The package exposes it only via its `exports` map, which classic
 * `moduleResolution: "node"` (this repo's setting) does not read — so we declare
 * the subpath here. `vector` is an opaque extension object passed straight to
 * PGliteDriver's `extensions`.
 */
declare module '@electric-sql/pglite/vector' {
    import type { Extension } from '@electric-sql/pglite'
    export const vector: Extension
}

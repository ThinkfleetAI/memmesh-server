/**
 * Pure helpers for hybrid retrieval. Kept in their own file (zero external
 * deps) so unit tests can validate the blend-weight contract without pulling
 * in the full memory service.
 */

import { MemoryScope } from '@activepieces/shared'

/** Default blend weight for hybrid retrieval — vector-favoring, keyword
 *  tie-breaks when embeddings are close. */
export const DEFAULT_HYBRID_ALPHA = 0.6

/**
 * Scope-adaptive blend weight for vector + BM25 retrieval. Deeper, more
 * personal scopes weight keyword/BM25 higher because the corpus is smaller
 * and recency/exact-match matters more; broader scopes lean on semantic
 * similarity.
 *
 * PATENT NOTE: This scope-adaptive blend is the patent-continuation surface
 * tied to the hierarchical-memory architecture — combining scope cascade
 * with adaptive retrieval weighting is the candidate claim.
 */
export function adaptiveAlphaForScope(scope?: MemoryScope): number {
    switch (scope) {
        case MemoryScope.SESSION: return 0.4
        case MemoryScope.USER:    return 0.45
        case MemoryScope.AGENT:   return 0.55
        case MemoryScope.PROJECT: return 0.6
        case MemoryScope.PLATFORM:return 0.7
        default:                  return DEFAULT_HYBRID_ALPHA
    }
}

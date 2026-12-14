import {
    DocumentSensitivity,
    DocumentVisibility,
    WithheldReason,
} from '@activepieces/shared'
import { describe, expect, it } from 'vitest'
import {
    ACL_STALE_AFTER_MS,
    buildVisibilityPredicate,
    defaultAccessPolicy,
    explainWithheld,
} from '../../../src/app/knowledge-base/knowledge-base-access'

const NOW = new Date('2026-08-24T12:00:00.000Z')

const principal = {
    userId: 'user-alice',
    projectId: 'proj-1',
}

describe('knowledge base visibility predicate', () => {
    /**
     * The placeholder offset is the thing most likely to be silently wrong.
     * A predicate that compares against the wrong parameter returns an empty
     * set, which reads as "no matches" rather than as a bug — which is exactly
     * how the additive retrieval arms sat dead against a hard-coded $3.
     */
    it('numbers its placeholders from the offset it was given', () => {
        const { sql, params, nextParamIndex } = buildVisibilityPredicate({
            alias: 'd',
            principal,
            paramOffset: 3,
            now: NOW,
        })

        const placeholders = [...sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1]))
        expect(Math.min(...placeholders)).toBe(4)
        expect(Math.max(...placeholders)).toBe(nextParamIndex)
        expect(placeholders.length).toBe(params.length)
        // Every placeholder from offset+1..nextParamIndex is used exactly once.
        expect([...placeholders].sort((a, b) => a - b)).toEqual(
            params.map((_, index) => index + 4),
        )
    })

    it('binds the user id as a jsonb scalar for the containment check', () => {
        const { params } = buildVisibilityPredicate({
            alias: 'd',
            principal,
            paramOffset: 0,
            now: NOW,
        })
        expect(params).toContain(JSON.stringify('user-alice'))
    })

    it('offers no named-principal branch to a service principal', () => {
        const { sql } = buildVisibilityPredicate({
            alias: 'd',
            principal: { userId: null, projectId: 'proj-1' },
            paramOffset: 0,
            now: NOW,
        })
        expect(sql).not.toContain('userIds')
    })

    it('always requires a policy to be present — null is not open', () => {
        const { sql } = buildVisibilityPredicate({
            alias: 'd',
            principal,
            paramOffset: 0,
            now: NOW,
        })
        expect(sql).toContain('d."accessPolicy" IS NOT NULL')
    })

    it('excludes soft-deleted documents', () => {
        const { sql } = buildVisibilityPredicate({
            alias: 'd',
            principal,
            paramOffset: 0,
            now: NOW,
        })
        expect(sql).toContain('d."deletedAt" IS NULL')
    })

    it('holds only synced documents to the ACL freshness check', () => {
        const { sql } = buildVisibilityPredicate({
            alias: 'd',
            principal,
            paramOffset: 0,
            now: NOW,
        })
        expect(sql).toContain('d."sourceId" IS NULL OR')
    })

    it('cuts the staleness window off at the configured age', () => {
        const { params } = buildVisibilityPredicate({
            alias: 'd',
            principal,
            paramOffset: 0,
            now: NOW,
        })
        const expected = new Date(NOW.getTime() - ACL_STALE_AFTER_MS).toISOString()
        expect(params).toContain(expected)
    })

    it('keeps RESTRICTED out of the default ceiling and lets it back in explicitly', () => {
        const byDefault = buildVisibilityPredicate({
            alias: 'd',
            principal,
            paramOffset: 0,
            now: NOW,
        })
        const defaultTiers = byDefault.params.find(Array.isArray) as DocumentSensitivity[]
        expect(defaultTiers).not.toContain(DocumentSensitivity.RESTRICTED)
        expect(defaultTiers).toContain(DocumentSensitivity.CONFIDENTIAL)

        const raised = buildVisibilityPredicate({
            alias: 'd',
            principal,
            paramOffset: 0,
            sensitivityCeiling: DocumentSensitivity.RESTRICTED,
            now: NOW,
        })
        const raisedTiers = raised.params.find(Array.isArray) as DocumentSensitivity[]
        expect(raisedTiers).toContain(DocumentSensitivity.RESTRICTED)
    })

    it('honours the alias it is given', () => {
        const { sql } = buildVisibilityPredicate({
            alias: 'doc',
            principal,
            paramOffset: 0,
            now: NOW,
        })
        expect(sql).toContain('doc."deletedAt"')
        expect(sql).not.toContain('d."deletedAt"')
    })
})

describe('withheld reasons', () => {
    const base = {
        accessPolicy: { visibility: DocumentVisibility.RESTRICTED, principals: { userIds: ['user-bob'] } },
        sensitivity: DocumentSensitivity.INTERNAL,
        sourceId: null,
        aclSyncedAt: null,
    }

    it('reports a missing policy distinctly from a denial', () => {
        expect(explainWithheld({
            document: { ...base, accessPolicy: null },
            principal,
            now: NOW,
        })).toBe(WithheldReason.POLICY_MISSING)
    })

    it('reports a stale mirror for synced documents', () => {
        const stale = new Date(NOW.getTime() - ACL_STALE_AFTER_MS - 1000).toISOString()
        expect(explainWithheld({
            document: { ...base, sourceId: 'src-1', aclSyncedAt: stale },
            principal,
            now: NOW,
        })).toBe(WithheldReason.ACL_STALE)
    })

    it('treats a synced document that was never mirrored as stale', () => {
        expect(explainWithheld({
            document: { ...base, sourceId: 'src-1', aclSyncedAt: null },
            principal,
            now: NOW,
        })).toBe(WithheldReason.ACL_STALE)
    })

    it('reports the ceiling when the tier is the blocker', () => {
        expect(explainWithheld({
            document: { ...base, sensitivity: DocumentSensitivity.RESTRICTED },
            principal,
            now: NOW,
        })).toBe(WithheldReason.SENSITIVITY_CEILING)
    })

    it('reports a plain denial when the caller is simply not named', () => {
        expect(explainWithheld({ document: base, principal, now: NOW })).toBe(WithheldReason.NOT_PERMITTED)
    })
})

describe('ingest-time default policy', () => {
    /**
     * The read path may only treat null as fail-closed because the write path
     * always records something explicit.
     */
    it('is brain-visible and concrete', () => {
        expect(defaultAccessPolicy()).toEqual({ visibility: DocumentVisibility.BRAIN })
    })
})

import { describe, expect, it } from 'vitest'
import { ImportTargetEntity } from '@activepieces/shared'
import { BUNDLED_MAPPINGS } from '../../../src/app/imports/mappings'
import {
    normalizePieceName,
    PIECE_AUTO_CONFIG,
} from '../../../src/app/imports/piece-registry'
import { resolveMapping } from '../../../src/app/imports/import-mapping'

/**
 * Guards against the ef1b0f80 / PR #440 incident: a piece can sit in
 * PIECE_AUTO_CONFIG (so the wizard happily creates an ImportSource for
 * it) while having no entry in BUNDLED_MAPPINGS, causing every sync to
 * fail at runtime with "No mapping configured for piece=...".
 *
 * We assert the registry and the bundle stay in lockstep, and that each
 * mapping has the minimum shape the runner needs.
 */
describe('imports/BUNDLED_MAPPINGS parity with PIECE_AUTO_CONFIG', () => {
    const registrations: Array<{ pieceKey: string, fullName: string, entity: ImportTargetEntity }> = []
    for (const cfg of Object.values(PIECE_AUTO_CONFIG)) {
        for (const e of cfg.entities) {
            registrations.push({
                pieceKey: normalizePieceName(cfg.pieceName),
                fullName: cfg.pieceName,
                entity: e.entity,
            })
        }
    }

    it.each(registrations)(
        'BUNDLED_MAPPINGS has $pieceKey.$entity',
        ({ pieceKey, entity }) => {
            const bundle = BUNDLED_MAPPINGS[pieceKey]
            expect(bundle, `no bundle entry for piece="${pieceKey}"`).toBeDefined()
            const mapping = bundle[entity]
            expect(mapping, `no mapping for ${pieceKey}.${entity}`).toBeDefined()
            expect(typeof mapping.externalIdPath).toBe('string')
            expect(mapping.externalIdPath.length).toBeGreaterThan(0)
            expect(mapping.fields).toBeTypeOf('object')
            expect(Object.keys(mapping.fields).length).toBeGreaterThan(0)
        },
    )

    it.each(registrations)(
        'resolveMapping resolves $fullName + $entity using the full piece name',
        async ({ fullName, entity }) => {
            const resolved = await resolveMapping(fullName, entity, null)
            expect(resolved, `resolveMapping returned null for ${fullName}/${entity}`).not.toBeNull()
            expect(resolved!.externalIdPath.length).toBeGreaterThan(0)
        },
    )
})

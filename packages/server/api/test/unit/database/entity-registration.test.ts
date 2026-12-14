import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

import { describe, expect, it } from 'vitest'

/**
 * Every entity a repository is built from must be registered with the
 * datasource.
 *
 * TypeORM resolves entities by metadata registered at connection time, so an
 * `EntitySchema` that is imported, migrated and used still throws
 * `No metadata for "<table>" was found` the first time a repo touches it. That
 * failure is invisible until the specific endpoint runs: it type-checks, it
 * builds, CI is green, and the feature is simply broken in production.
 *
 * It happened to `LicenseActivationCodeEntity` — entity file, migration and
 * service all present, never added to `getEntities()`, so "email me an
 * activation code" answered 500 on an otherwise healthy deployment. Its two
 * siblings in the same directory were registered, which is what makes this
 * worth a guard rather than more care: the omission looks exactly like the
 * surrounding correct code.
 *
 * Static rather than runtime because `getEntities()` is private and opening it
 * up for a test would be the wrong trade — this reads the same source a
 * reviewer would.
 */

const SRC = join(__dirname, '../../../src/app')

/** Files that legitimately register entities with a datasource. */
const REGISTRIES = [
    'database/database-connection.ts',
    'database/legacy-ee-entities.ts',
]

function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) {
            walk(p, out)
        }
        else if (name.endsWith('.ts')) {
            out.push(p)
        }
    }
    return out
}

describe('entity registration', () => {
    it('every entity used by a repoFactory is registered with the datasource', () => {
        const registered = REGISTRIES
            .map((r) => {
                try {
                    return readFileSync(join(SRC, r), 'utf8')
                }
                catch {
                    return ''
                }
            })
            .join('\n')

        const used = new Set<string>()
        for (const file of walk(SRC)) {
            const src = readFileSync(file, 'utf8')
            for (const m of src.matchAll(/repoFactory(?:<[^>]*>)?\(\s*([A-Za-z0-9_]+Entity)\b/g)) {
                used.add(m[1])
            }
        }

        expect(used.size).toBeGreaterThan(20)

        const missing = [...used].filter((e) => !registered.includes(e)).sort()
        expect(
            missing,
            `these entities back a repository but are not registered with the datasource, so the first\n`
            + `query against them throws "No metadata for ... was found" at run time:\n  `
            + missing.join('\n  '),
        ).toEqual([])
    })
})

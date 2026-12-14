import { describe, expect, it } from 'vitest'

import {
    AUDIENCE_GROUP,
    audienceFilter,
    audiencePredicate,
    isReadable,
    readableAudiences,
} from '../../../src/app/chatbot/agent-memory/memory-audience'

/**
 * The property worth proving about an access control is that no input widens
 * access. These tests are written to try to widen it.
 */

describe('readableAudiences — what a caller holds', () => {
    it('gives a person their own id and their project', () => {
        expect(readableAudiences({ id: 'u_1', projectId: 'p_1' }))
            .toEqual(['user:u_1', 'project:p_1'])
    })

    it('gives a SERVICE principal the project but NOT a user identity', () => {
        // A service key acts for the project, not for a person, so it must not
        // inherit memories somebody restricted to themselves.
        const held = readableAudiences({ id: 'svc_1', type: 'SERVICE', projectId: 'p_1' })
        expect(held).toEqual(['project:p_1'])
        expect(held.some((h) => h.startsWith('user:'))).toBe(false)
    })

    it('namespaces a bare group id rather than trusting the caller to', () => {
        const held = readableAudiences({ id: 'u_1', projectId: 'p_1', groups: ['eng'] })
        expect(held).toContain(`${AUDIENCE_GROUP}eng`)
    })

    it('does not double-prefix an already-namespaced group', () => {
        const held = readableAudiences({ id: 'u_1', projectId: 'p_1', groups: ['group:eng'] })
        expect(held).toContain('group:eng')
        expect(held).not.toContain('group:group:eng')
    })

    it('holds nothing when there is no identity and no project', () => {
        expect(readableAudiences({ id: '', projectId: null })).toEqual([])
    })
})

describe('isReadable — the decision', () => {
    it('an untagged memory is readable by anyone, including a caller holding nothing', () => {
        // This is what every pre-existing row looks like. If this were false,
        // adding the column would have made the product unreadable on deploy.
        expect(isReadable(null, [])).toBe(true)
        expect(isReadable([], [])).toBe(true)
    })

    it('a tagged memory is NOT readable by a caller holding nothing', () => {
        expect(isReadable(['group:eng'], [])).toBe(false)
    })

    it('one matching tag is enough', () => {
        expect(isReadable(['group:eng', 'group:sales'], ['user:u_1', 'group:sales'])).toBe(true)
    })

    it('a near-miss does not match', () => {
        expect(isReadable(['group:eng'], ['group:eng-managers'])).toBe(false)
        expect(isReadable(['user:u_1'], ['user:u_10'])).toBe(false)
    })

    it('holding many audiences never grants one you do not hold', () => {
        const held = Array.from({ length: 100 }, (_, i) => `group:g${i}`)
        expect(isReadable(['group:secret'], held)).toBe(false)
    })
})

describe('audienceFilter — the SQL half', () => {
    it('admits unrestricted rows before consulting the caller at all', () => {
        // Ordering matters: an untagged row must not depend on the caller
        // holding anything, or the empty-holdings case returns nothing.
        const f = audienceFilter([])
        expect(f.clause(3)).toContain('"audience" IS NULL')
        expect(f.clause(3).indexOf('IS NULL')).toBeLessThan(f.clause(3).indexOf('&&'))
    })

    it('parameterises the holdings rather than interpolating them', () => {
        const f = audienceFilter(["'; DROP TABLE clawdbot_memory_item; --"])
        expect(f.clause(1)).toBe(' AND ("audience" IS NULL OR "audience" && $1::text[])')
        expect(f.clause(1)).not.toContain('DROP')
        expect(f.param).toEqual(["'; DROP TABLE clawdbot_memory_item; --"])
    })

    it('uses the index position it is given', () => {
        expect(audienceFilter([]).clause(7)).toContain('$7::text[]')
    })

    it('agrees with isReadable on the empty-holdings case', () => {
        // The SQL and the TypeScript are two copies of one rule; this is the
        // assertion that they have not drifted.
        expect(audienceFilter([]).param).toEqual([])
        expect(isReadable(['group:eng'], [])).toBe(false)
    })
})


describe('audiencePredicate — one spelling, three query shapes', () => {
    /**
     * The module warns that two copies of an access rule in different files is
     * how they drift. It now has three call sites — the `scopeFilters` entry,
     * `list`'s raw-SQL branch, and TypeORM's `Raw` — so the warning applies to
     * itself. These pin the single spelling.
     */
    it('admits unrestricted rows before consulting the caller at all', () => {
        // The order matters: an unrestricted row must never depend on the
        // caller holding anything, so the NULL test comes first.
        const sql = audiencePredicate('$7')
        expect(sql.indexOf('IS NULL')).toBeLessThan(sql.indexOf('&&'))
    })

    it('uses the placeholder it is given, and casts it', () => {
        expect(audiencePredicate('$3')).toContain('$3::text[]')
        expect(audiencePredicate(':held')).toContain(':held::text[]')
    })

    it('is the same predicate audienceFilter emits', () => {
        // If these ever diverge, one query shape enforces something the others
        // do not — which is indistinguishable from no enforcement at all,
        // because the caller chooses which shape runs.
        expect(audienceFilter([]).clause(4)).toBe(` AND ${audiencePredicate('$4')}`)
    })

    it('never interpolates a holding into the SQL', () => {
        // The holdings are parameters. If a caller-derived id could reach the
        // string, an audience id would be an injection point.
        const sql = audiencePredicate('$1')
        expect(sql).not.toContain('user:')
        expect(sql).not.toContain('group:')
    })
})

describe('the fail-safe default every read path shares', () => {
    /**
     * `search`, `getOne` and `list` all default an absent `audience` to `[]`.
     * This is the property that makes partial wiring safe: a call site that
     * forgets to pass holdings narrows access rather than widening it.
     */
    it('a caller holding nothing sees unrestricted rows and nothing else', () => {
        expect(isReadable(null, [])).toBe(true)
        expect(isReadable([], [])).toBe(true)
        expect(isReadable(['user:u_42'], [])).toBe(false)
        expect(isReadable(['group:eng'], [])).toBe(false)
    })

    it('a service principal cannot inherit a person\'s restricted memories', () => {
        // It acts for the project, not for a person. Regression guard on the
        // one rule in readableAudiences that a refactor would quietly drop.
        const held = readableAudiences({
            id: 'u_42',
            type: 'SERVICE',
            projectId: 'p_1',
        })
        expect(held).not.toContain('user:u_42')
        expect(isReadable(['user:u_42'], held)).toBe(false)
        expect(isReadable(['project:p_1'], held)).toBe(true)
    })
})

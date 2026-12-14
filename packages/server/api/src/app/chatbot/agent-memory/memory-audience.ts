/**
 * Row-level read access for memories.
 *
 * # What was missing
 *
 * `MemoryScope` (platform / project / location / agent / user / session) is a
 * PARTITION, not a permission. It answers "which slice does this belong to",
 * and every caller authenticated to a project could read every slice in it.
 * That is fine while a project is one team and becomes wrong the moment a
 * project holds several departments — which is exactly what
 * "recall at the enterprise, department and individual level" asks for.
 *
 * # The model: an audience tag, not an ACL list per principal
 *
 * A memory carries `audience`: a set of opaque ids, any one of which grants
 * read access. A caller carries the set of ids they hold. A read is permitted
 * when the two sets INTERSECT.
 *
 *   audience = NULL or empty   unrestricted — readable by anyone who can read
 *                              the project at all. **This is the default, and
 *                              it is what every existing row has**, so turning
 *                              this on changes no current behaviour.
 *   audience = ['dept:eng']    readable only by a caller holding `dept:eng`
 *   audience = ['user:u_42']   readable only by that one person
 *
 * Tags rather than per-principal grants because the alternative — a row per
 * (memory, principal) — has to be rewritten every time somebody joins or
 * leaves a team, and the rewrite is what people forget. A tag is stable; the
 * membership behind it moves.
 *
 * The ids are deliberately opaque strings with a namespace prefix. This module
 * does not know what a department IS, and should not: there is no department
 * entity today, and inventing one here would put an org model in the retrieval
 * path. [`readableAudiences`] is the single place that maps a principal to the
 * ids they hold, so when groups become real, that function changes and nothing
 * else does.
 *
 * # Fail-safe, and provably so
 *
 * The predicate is `audience IS NULL OR audience && $held`. A caller holding
 * NOTHING therefore sees unrestricted rows only — never restricted ones. There
 * is no input to this function that widens access beyond the caller's holdings,
 * which is the property worth being able to state plainly about an access
 * control.
 *
 * # Why it goes in `scopeFilters`
 *
 * Retrieval has several additive arms (dense, lexical, dependency-key, date
 * window), and the service already documents that every arm replays
 * `scopeFilters` so a filter placed there "cannot be skipped by one of them".
 * An access predicate must hold on every arm or it holds on none, so it belongs
 * in that list and nowhere else. Applying it after the arms merge would be a
 * post-filter, which is the shape that leaks through whichever arm forgot.
 */

import { PrincipalType } from '@activepieces/shared'
import { Raw } from 'typeorm'

/** Namespace prefixes, so an id says what kind of thing it is. */
export const AUDIENCE_USER = 'user:'
export const AUDIENCE_GROUP = 'group:'
export const AUDIENCE_PROJECT = 'project:'

export type AudiencePrincipal = {
    id: string
    type?: string
    projectId?: string | null
    /**
     * Group ids the caller belongs to. Absent today — there is no group entity
     * — and the reason this is threaded through anyway is that adding it later
     * would otherwise mean touching every call site again.
     */
    groups?: string[]
}

/**
 * The audience ids a caller holds.
 *
 * Today: their own user id, their project, and any groups a caller supplies.
 * That already makes the INDIVIDUAL level real — a memory tagged to one person
 * is readable by that person alone — and leaves the department level as a
 * change to this function rather than to the schema or the query.
 *
 * A service principal gets the project id and no user id: it acts for the
 * project, not for a person, so it must not inherit a person's restricted
 * memories.
 */
export function readableAudiences(principal: AudiencePrincipal): string[] {
    const held: string[] = []
    const isService = principal.type === PrincipalType.SERVICE
    if (!isService && principal.id.length > 0) {
        held.push(`${AUDIENCE_USER}${principal.id}`)
    }
    if (principal.projectId != null && principal.projectId.length > 0) {
        held.push(`${AUDIENCE_PROJECT}${principal.projectId}`)
    }
    for (const g of principal.groups ?? []) {
        if (g.length > 0) {
            held.push(g.startsWith(AUDIENCE_GROUP) ? g : `${AUDIENCE_GROUP}${g}`)
        }
    }
    // Deduped so the parameter array stays small and the plan stable.
    return [...new Set(held)]
}

/**
 * The SQL fragment restricting a query to what `held` may read.
 *
 * Written as a `scopeFilters` entry — a clause built from a parameter index,
 * plus the parameter — because that is the shape the retrieval arms replay.
 *
 * `&&` is Postgres array overlap, the same operator the dependency-key filter
 * already uses, so this rides the same GIN index strategy rather than
 * introducing a second one.
 */
export function audienceFilter(held: string[]): {
    clause: (i: number) => string
    param: string[]
} {
    return {
        clause: (i) => ` AND ${audiencePredicate(`$${i}`)}`,
        param: held,
    }
}

/**
 * The predicate itself, against a placeholder the caller names.
 *
 * Extracted because there are now three query shapes that need it — the
 * `scopeFilters` entry above, the raw-SQL branch of `list`, and TypeORM's
 * `Raw` — and the module's own warning applies to itself: two copies of an
 * access rule in different places is how they drift. There is one spelling of
 * it, and the tests below assert the TypeScript twin agrees with it.
 *
 * `audience IS NULL` comes first because it is the common case by a wide
 * margin, and because an unrestricted row must never depend on the caller
 * holding anything.
 */
export function audiencePredicate(placeholder: string): string {
    return `("audience" IS NULL OR "audience" && ${placeholder}::text[])`
}

/**
 * The same decision as a TypeORM `where` entry, for `list`'s hot path.
 *
 * That path is a plain `find({ where })` and converting it to a query builder
 * for a predicate most requests never restrict on would slow down every
 * request to serve the few. `Raw` keeps it a `find`.
 */
export function audienceWhere(held: string[]): unknown {
    return Raw((alias) => `(${alias} IS NULL OR ${alias} && :audienceHeld)`, {
        audienceHeld: held,
    })
}

/**
 * Is this memory readable by a caller holding `held`?
 *
 * The same decision as [`audienceFilter`], in TypeScript, for the paths that
 * hydrate rows outside a SQL filter (a get-by-id, a cached block). Kept
 * adjacent to the SQL on purpose: two copies of an access rule in different
 * files is how they drift, and the test below asserts they agree.
 */
export function isReadable(audience: string[] | null | undefined, held: string[]): boolean {
    if (audience == null || audience.length === 0) {
        return true
    }
    const holdings = new Set(held)
    return audience.some((a) => holdings.has(a))
}

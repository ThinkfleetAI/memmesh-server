import {
    DocumentAccessPolicy,
    DocumentSensitivity,
    DocumentVisibility,
    SENSITIVITY_RANK,
    WithheldReason,
} from '@activepieces/shared'

/**
 * The access predicate for knowledge base retrieval.
 *
 * THE RULE THIS FILE EXISTS TO ENFORCE
 *
 * The ACL goes in the same SQL as the vector ordering. It is never a filter
 * applied to results after the fact.
 *
 * Post-filtering looks equivalent and is not: fetch the top 50 by similarity,
 * drop what the caller may not see, and a user with narrow permissions gets 12
 * results where a colleague gets 50. Effective k then varies per user, recall
 * degrades in proportion to how restricted someone is, and the degradation is
 * invisible — the response looks like a normal short answer. Retrieval here is
 * already fetch-bound rather than ranking-bound, so silently shrinking the
 * candidate pool is the most expensive mistake available.
 *
 * With the predicate inside the query, a restricted caller still gets their
 * full top-k, drawn from the documents they can actually see.
 */

/**
 * How long a synced document's mirrored ACL may go un-refreshed before the
 * document is treated as unreadable.
 *
 * Source permissions drift constantly, and a sync that has quietly been failing
 * is indistinguishable from one that has nothing to do. Seven days is a
 * starting value, not a researched one — see the open question in
 * docs/enterprise-document-ingestion.md.
 */
export const ACL_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Sensitivity ceiling for ordinary retrieval. RESTRICTED documents never enter
 * a general answer; reaching them takes an explicit, separately audited call.
 */
export const DEFAULT_SENSITIVITY_CEILING = DocumentSensitivity.CONFIDENTIAL

export type AccessPrincipal = {
    /** Null for service principals, which get brain-visible documents only. */
    userId: string | null
    projectId: string
    /** Mirrored source groups. Stored now; enforced when directory sync lands. */
    groupIds?: string[]
}

export type VisibilityPredicate = {
    /** SQL fragment referencing the document alias passed in. */
    sql: string
    /** Values for the placeholders, in order, starting at `paramOffset + 1`. */
    params: unknown[]
    /** Next free placeholder index for the caller to continue from. */
    nextParamIndex: number
}

function allowedTiers(ceiling: DocumentSensitivity): DocumentSensitivity[] {
    const max = SENSITIVITY_RANK[ceiling]
    return Object.values(DocumentSensitivity).filter((tier) => SENSITIVITY_RANK[tier] <= max)
}

/**
 * Build the visibility predicate for a document alias (e.g. `d`).
 *
 * `paramOffset` is the count of placeholders the caller has already consumed —
 * pass it honestly. A hard-coded index here would silently match the wrong
 * value and return an empty set that reads as "nothing found" rather than as a
 * bug, which is exactly how the additive retrieval arms sat dead for months.
 */
export function buildVisibilityPredicate(params: {
    alias: string
    principal: AccessPrincipal
    paramOffset: number
    sensitivityCeiling?: DocumentSensitivity
    now?: Date
}): VisibilityPredicate {
    const {
        alias,
        principal,
        paramOffset,
        sensitivityCeiling = DEFAULT_SENSITIVITY_CEILING,
        now = new Date(),
    } = params

    const values: unknown[] = []
    let idx = paramOffset

    const next = (value: unknown): string => {
        values.push(value)
        idx += 1
        return `$${idx}`
    }

    const clauses: string[] = [
        `${alias}."deletedAt" IS NULL`,
        // FAIL CLOSED. A null policy is not "no restrictions", it is a document
        // that never went through the write path that assigns one. The service
        // sets an explicit policy at ingest, so null here means something
        // bypassed it — treat that as restricted, not as open.
        `${alias}."accessPolicy" IS NOT NULL`,
    ]

    const brainVisible = `${alias}."accessPolicy"->>'visibility' = ${next(DocumentVisibility.BRAIN)}`
    if (principal.userId === null) {
        clauses.push(`(${brainVisible})`)
    }
    else {
        const named = `${alias}."accessPolicy"->'principals'->'userIds' @> ${next(JSON.stringify(principal.userId))}::jsonb`
        clauses.push(`(${brainVisible} OR ${named})`)
    }

    // Staleness applies only to synced documents. A manual upload has no source
    // ACL to drift, so holding it to a refresh schedule would be nonsense.
    const staleCutoff = new Date(now.getTime() - ACL_STALE_AFTER_MS).toISOString()
    clauses.push(
        `(${alias}."sourceId" IS NULL OR (${alias}."aclSyncedAt" IS NOT NULL AND ${alias}."aclSyncedAt" >= ${next(staleCutoff)}))`,
    )

    clauses.push(`${alias}."sensitivity" = ANY(${next(allowedTiers(sensitivityCeiling))})`)

    return {
        sql: clauses.join('\n              AND '),
        params: values,
        nextParamIndex: idx,
    }
}

/**
 * Why a document the caller could not see was withheld.
 *
 * Used for the audit trail only. It runs against rows the predicate has already
 * excluded, so it explains a decision rather than making one — the SQL is
 * always the authority on whether something was returned.
 */
export function explainWithheld(params: {
    document: {
        accessPolicy: DocumentAccessPolicy | null
        sensitivity: DocumentSensitivity
        sourceId: string | null
        aclSyncedAt: string | null
    }
    principal: AccessPrincipal
    sensitivityCeiling?: DocumentSensitivity
    now?: Date
}): WithheldReason {
    const {
        document,
        principal,
        sensitivityCeiling = DEFAULT_SENSITIVITY_CEILING,
        now = new Date(),
    } = params

    if (document.accessPolicy === null) {
        return WithheldReason.POLICY_MISSING
    }

    if (document.sourceId !== null) {
        const syncedAt = document.aclSyncedAt === null ? null : new Date(document.aclSyncedAt).getTime()
        if (syncedAt === null || now.getTime() - syncedAt > ACL_STALE_AFTER_MS) {
            return WithheldReason.ACL_STALE
        }
    }

    if (SENSITIVITY_RANK[document.sensitivity] > SENSITIVITY_RANK[sensitivityCeiling]) {
        return WithheldReason.SENSITIVITY_CEILING
    }

    const policy = document.accessPolicy
    if (policy.visibility === DocumentVisibility.BRAIN) {
        // Visible to the brain but still excluded — the ceiling check above is
        // the only remaining explanation.
        return WithheldReason.SENSITIVITY_CEILING
    }

    const namedUsers = policy.principals?.userIds ?? []
    if (principal.userId !== null && namedUsers.includes(principal.userId)) {
        return WithheldReason.SENSITIVITY_CEILING
    }

    return WithheldReason.NOT_PERMITTED
}

/**
 * The policy assigned at ingest when the caller does not supply one.
 *
 * Explicit rather than implicit: writing the default down at write time is what
 * lets the read path treat null as fail-closed instead of having to guess which
 * nulls are intentional.
 */
export function defaultAccessPolicy(): DocumentAccessPolicy {
    return { visibility: DocumentVisibility.BRAIN }
}

import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'

/**
 * Governance types for brain knowledge bases — see
 * docs/enterprise-document-ingestion.md.
 *
 * The document is the ACL anchor: permissions and classification live here, and
 * anything derived from a document resolves its visibility by joining back to
 * the document rather than caching a copy of the decision.
 */

/**
 * A policy decision a human owns. A detector may annotate a document (see
 * `SensitiveFlag`) but may never change this — collapsing the two would let a
 * classifier silently downgrade something an admin had classified.
 */
export enum DocumentSensitivity {
    PUBLIC = 'PUBLIC',
    INTERNAL = 'INTERNAL',
    CONFIDENTIAL = 'CONFIDENTIAL',
    RESTRICTED = 'RESTRICTED',
}

/** Ordering for ceiling comparisons. Higher is more sensitive. */
export const SENSITIVITY_RANK: Record<DocumentSensitivity, number> = {
    [DocumentSensitivity.PUBLIC]: 0,
    [DocumentSensitivity.INTERNAL]: 1,
    [DocumentSensitivity.CONFIDENTIAL]: 2,
    [DocumentSensitivity.RESTRICTED]: 3,
}

/** Evidence a detector produced. Annotation only — never a policy decision. */
export enum SensitiveFlag {
    PII = 'pii',
    PHI = 'phi',
    PCI = 'pci',
    CREDENTIALS = 'credentials',
    FINANCIAL = 'financial',
}

export enum DocumentVisibility {
    /** Anyone who can read the brain can read this document. */
    BRAIN = 'brain',
    /** Only the named principals. The default when a policy is missing. */
    RESTRICTED = 'restricted',
}

export const DocumentAccessPolicy = Type.Object({
    visibility: Type.Enum(DocumentVisibility),
    principals: Type.Optional(Type.Object({
        userIds: Type.Optional(Type.Array(Type.String())),
        /** Mirrored from the source system; enforcement needs a directory sync. */
        groupIds: Type.Optional(Type.Array(Type.String())),
    })),
    /** Provenance for the mirror. Never authoritative on its own. */
    sourceAcl: Type.Optional(Type.Object({
        provider: Type.String(),
        externalId: Nullable(Type.String()),
        syncedAt: Nullable(Type.String()),
    })),
})
export type DocumentAccessPolicy = Static<typeof DocumentAccessPolicy>

/**
 * The policy applied when `accessPolicy` is null, malformed, or its ACL sync is
 * stale. Fail closed: a sync failure must never open a door.
 */
export const FAIL_CLOSED_POLICY: DocumentAccessPolicy = {
    visibility: DocumentVisibility.RESTRICTED,
    principals: { userIds: [], groupIds: [] },
}

/**
 * Authority tier for the conflict rule: when a document fact and a conversation
 * fact disagree about the same entity and predicate, higher authority wins, and
 * ties surface both with provenance rather than silently picking one.
 */
export enum DocumentAuthority {
    /** Chat, scratch notes, unreviewed uploads. */
    INFORMAL = 25,
    /** Default for synced corpora. */
    STANDARD = 50,
    /** Reviewed internal documentation. */
    REVIEWED = 75,
    /** Published policy, contracts, systems of record. */
    AUTHORITATIVE = 100,
}

export enum KnowledgeBaseAccessAction {
    SEARCH = 'SEARCH',
    LOOKUP = 'LOOKUP',
    DOCUMENT_READ = 'DOCUMENT_READ',
}

/**
 * Why documents were withheld from a result. Recorded so the audit trail can
 * prove a negative — an access log of successes alone cannot answer "prove this
 * contractor's assistant never saw the M&A folder".
 */
export enum WithheldReason {
    NOT_PERMITTED = 'NOT_PERMITTED',
    SENSITIVITY_CEILING = 'SENSITIVITY_CEILING',
    POLICY_MISSING = 'POLICY_MISSING',
    ACL_STALE = 'ACL_STALE',
}

export const KnowledgeBaseAccessEvent = Type.Object({
    ...BaseModelSchema,
    projectId: Type.String(),
    brainId: Nullable(Type.String()),
    knowledgeBaseId: Type.String(),
    principalId: Nullable(Type.String()),
    principalType: Type.String(),
    action: Type.Enum(KnowledgeBaseAccessAction),
    query: Nullable(Type.String()),
    grantedDocumentIds: Nullable(Type.Array(Type.String())),
    grantedChunkIds: Nullable(Type.Array(Type.String())),
    withheldDocumentIds: Nullable(Type.Array(Type.String())),
    withheldReason: Nullable(Type.Enum(WithheldReason)),
    resultCount: Type.Number(),
    latencyMs: Nullable(Type.Number()),
})
export type KnowledgeBaseAccessEvent = Static<typeof KnowledgeBaseAccessEvent>

export const ListAccessEventsRequest = Type.Object({
    /** "show me every answer that used this document" */
    documentId: Type.Optional(Type.String()),
    /** "prove this principal never saw X" */
    principalId: Type.Optional(Type.String()),
    knowledgeBaseId: Type.Optional(Type.String()),
    action: Type.Optional(Type.Enum(KnowledgeBaseAccessAction)),
    createdAfter: Type.Optional(Type.String()),
    createdBefore: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 200 })),
    cursor: Type.Optional(Type.String()),
})
export type ListAccessEventsRequest = Static<typeof ListAccessEventsRequest>

export const UpdateDocumentGovernanceRequest = Type.Object({
    sensitivity: Type.Optional(Type.Enum(DocumentSensitivity)),
    authority: Type.Optional(Type.Number({ minimum: 0, maximum: 100 })),
    accessPolicy: Type.Optional(DocumentAccessPolicy),
})
export type UpdateDocumentGovernanceRequest = Static<typeof UpdateDocumentGovernanceRequest>

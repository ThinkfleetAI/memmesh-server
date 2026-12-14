import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * Delivery path taken when an engagement rule fired.
 */
export enum EngagementDispatchPath {
    INTERNAL_AGENT = 'internal_agent',
    WEBHOOK = 'webhook',
    LINKED_FLOW = 'linked_flow',
}

/**
 * Outcome of a single dispatch attempt.
 */
export enum EngagementDispatchStatus {
    SUCCESS = 'success',
    FAILED = 'failed',
    SKIPPED = 'skipped',
}

/**
 * Audit row written for every rule → contact dispatch attempt.
 *
 * Gives operators a project-wide history of "which rule reached which
 * customer at what time via what path with which variant" without
 * having to crawl the per-rule execution details.
 *
 * Also drives the polling trigger in the customer-engagement piece:
 * flows poll for new dispatches since their last cursor.
 */
export const ClawdbotEngagementDispatchLog = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    engagementRuleId: ApId,
    engagementExecutionId: Nullable(Type.String()),
    contactId: ApId,
    chatIdentityId: Nullable(Type.String()),
    path: Type.Enum(EngagementDispatchPath),
    status: Type.Enum(EngagementDispatchStatus),
    /** Template used (if any) — lets variant analytics join back */
    messageTemplateId: Nullable(Type.String()),
    /** Variant id that was selected by the renderer (null = primary) */
    variantId: Nullable(Type.String()),
    variantLabel: Nullable(Type.String()),
    /** Rendered body — truncated for storage */
    renderedSnippet: Nullable(Type.String()),
    /** Error message if status=failed */
    errorMessage: Nullable(Type.String()),
    /** When this dispatch was attempted (distinct from BaseModelSchema.created which tracks row insert) */
    dispatchedAt: Type.String(),
})
export type ClawdbotEngagementDispatchLog = Static<typeof ClawdbotEngagementDispatchLog>

/**
 * Query parameters for polling the dispatch log. Used by the
 * customer-engagement piece's engagement-rule-dispatched trigger.
 */
export const ListEngagementDispatchLogRequest = Type.Object({
    engagementRuleId: Type.Optional(Type.String()),
    contactId: Type.Optional(Type.String()),
    path: Type.Optional(Type.Enum(EngagementDispatchPath)),
    status: Type.Optional(Type.Enum(EngagementDispatchStatus)),
    /** Only return dispatches strictly after this timestamp (for polling cursor) */
    since: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
    offset: Type.Optional(Type.Number({ minimum: 0 })),
})
export type ListEngagementDispatchLogRequest = Static<typeof ListEngagementDispatchLogRequest>

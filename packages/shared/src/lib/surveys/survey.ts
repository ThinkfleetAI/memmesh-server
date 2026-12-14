import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common/base-model'
import { ApId } from '../common/id-generator'

/**
 * Survey + SurveyResponse — native customer feedback capture.
 *
 * Distinct from Reviews: surveys are *private* feedback owned by the
 * operator (NPS, CSAT, post-purchase survey, post-call satisfaction).
 * Reviews flow back into public platforms (Google, external). Surveys feed
 * Lattice as `SURVEY_RESPONSE` / `NPS_RESPONSE` outcomes so the AI
 * memory engine learns per-contact satisfaction signal.
 *
 * v1 distribution: operator shares a public URL `/v1/s/:projectId/:slug`
 * — anonymous responses allowed, customer attribution via `?c=<id>`
 * query param. Embed in email/SMS by interpolating the URL into a
 * message-template body. v2 will tokenize per-recipient links via the
 * Campaign send pipeline.
 */

// ─── Question types ────────────────────────────────────────────────

export enum SurveyQuestionType {
    /** Net Promoter Score — 0-10 scale, "How likely are you to recommend…" */
    NPS = 'nps',
    /** Customer Satisfaction — 1-5 scale. */
    CSAT = 'csat',
    /** Single-choice from a fixed list. */
    MULTIPLE_CHOICE = 'multiple_choice',
    /** Free-text response. */
    OPEN_TEXT = 'open_text',
    /** Yes / No. */
    BOOLEAN = 'boolean',
}

export const SurveyQuestion = Type.Object({
    /** Stable identifier — used as the response-payload key. */
    key: Type.String({ minLength: 1, maxLength: 64 }),
    type: Type.Enum(SurveyQuestionType),
    prompt: Type.String({ minLength: 1, maxLength: 500 }),
    /** Optional helper / disclaimer text beneath the prompt. */
    helper: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
    required: Type.Boolean(),
    /** Only meaningful for MULTIPLE_CHOICE — the options the user picks from. */
    options: Type.Optional(Type.Array(Type.String({ minLength: 1, maxLength: 100 }))),
})
export type SurveyQuestion = Static<typeof SurveyQuestion>

// ─── Style ─────────────────────────────────────────────────────────

export const SurveyStyle = Type.Object({
    /** Hex color for the submit button + accents. */
    primaryColor: Type.String({ pattern: '^#[0-9a-fA-F]{6}$' }),
    /** Shown after the customer submits the survey. */
    successMessage: Type.String({ minLength: 1, maxLength: 500 }),
    /** Optional intro shown above the first question. */
    intro: Type.Optional(Nullable(Type.String({ maxLength: 1000 }))),
})
export type SurveyStyle = Static<typeof SurveyStyle>

// ─── Survey entity ─────────────────────────────────────────────────

export const Survey = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    name: Type.String({ minLength: 1, maxLength: 200 }),
    /** URL-safe slug, unique within the project. */
    publicSlug: Type.String({ minLength: 1, maxLength: 96 }),
    questions: Type.Array(SurveyQuestion, { minItems: 1, maxItems: 20 }),
    style: SurveyStyle,
    /** When true, responses without `?c=<customerId>` attribution are
     *  accepted. When false, only customer-attributed responses are
     *  saved (anonymous submits return 400). */
    allowAnonymous: Type.Boolean(),
    enabled: Type.Boolean(),
    /** Cumulative counters — bumped by the public submit endpoint. */
    responses: Type.Number(),
    /** Average NPS score across attributed responses to the first NPS
     *  question in the survey. Null when no NPS responses yet. Refreshed
     *  on each submit, kept simple — full distribution lives on the
     *  responses table. */
    averageNps: Nullable(Type.Number()),
    createdByUserId: Nullable(ApId),
})
export type Survey = Static<typeof Survey>

// ─── SurveyResponse entity ─────────────────────────────────────────

export const SurveyResponse = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    projectId: ApId,
    surveyId: ApId,
    /** Null for anonymous responses. */
    customerId: Nullable(ApId),
    /** Keyed by SurveyQuestion.key. Values coerced to string/number/
     *  boolean depending on question type. */
    answers: Type.Record(Type.String(), Type.Union([Type.String(), Type.Number(), Type.Boolean(), Type.Null()])),
    /** Convenience extraction from `answers` — the NPS score from the
     *  first NPS question in the survey, if any. Null when the survey
     *  has no NPS question or this response didn't answer it. */
    npsScore: Nullable(Type.Number()),
    /** Optional referrer / source URL captured from the response page. */
    referrer: Nullable(Type.String()),
})
export type SurveyResponse = Static<typeof SurveyResponse>

// ─── Request shapes ────────────────────────────────────────────────

export const CreateSurveyRequest = Type.Object({
    name: Type.String({ minLength: 1, maxLength: 200 }),
    publicSlug: Type.Optional(Type.String({ minLength: 1, maxLength: 96 })),
    questions: Type.Array(SurveyQuestion, { minItems: 1, maxItems: 20 }),
    style: SurveyStyle,
    allowAnonymous: Type.Optional(Type.Boolean()),
    enabled: Type.Optional(Type.Boolean()),
})
export type CreateSurveyRequest = Static<typeof CreateSurveyRequest>

export const UpdateSurveyRequest = Type.Object({
    name: Type.Optional(Type.String({ minLength: 1, maxLength: 200 })),
    publicSlug: Type.Optional(Type.String({ minLength: 1, maxLength: 96 })),
    questions: Type.Optional(Type.Array(SurveyQuestion, { minItems: 1, maxItems: 20 })),
    style: Type.Optional(SurveyStyle),
    allowAnonymous: Type.Optional(Type.Boolean()),
    enabled: Type.Optional(Type.Boolean()),
})
export type UpdateSurveyRequest = Static<typeof UpdateSurveyRequest>

export const SubmitSurveyResponseRequest = Type.Object({
    /** Customer attribution token — for v1 this is just the raw
     *  customerId (HMAC tokenization comes in v2 when surveys ride the
     *  Campaign send pipeline). */
    customerId: Type.Optional(Nullable(Type.String())),
    answers: Type.Record(Type.String(), Type.Union([Type.String(), Type.Number(), Type.Boolean(), Type.Null()])),
    referrer: Type.Optional(Nullable(Type.String({ maxLength: 500 }))),
})
export type SubmitSurveyResponseRequest = Static<typeof SubmitSurveyResponseRequest>

export const SubmitSurveyResponseResult = Type.Object({
    ok: Type.Boolean(),
    successMessage: Type.String(),
})
export type SubmitSurveyResponseResult = Static<typeof SubmitSurveyResponseResult>

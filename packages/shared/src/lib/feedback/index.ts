import { Static, Type } from '@sinclair/typebox'

export enum FeedbackType {
    BUG = 'bug',
    FEATURE = 'feature',
}

export const SubmitFeedbackRequest = Type.Object({
    type: Type.Enum(FeedbackType),
    title: Type.String({ minLength: 1, maxLength: 200 }),
    description: Type.String({ maxLength: 5000 }),
    screenshot: Type.Optional(Type.String()),
    attachments: Type.Optional(Type.Array(Type.String(), { maxItems: 5 })),
    currentUrl: Type.String(),
    userAgent: Type.String(),
})
export type SubmitFeedbackRequest = Static<typeof SubmitFeedbackRequest>

export const SubmitFeedbackResponse = Type.Object({
    issueUrl: Type.String(),
    issueNumber: Type.Number(),
})
export type SubmitFeedbackResponse = Static<typeof SubmitFeedbackResponse>

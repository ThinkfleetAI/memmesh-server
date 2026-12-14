import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * A single phase in a chatbot's conversation flow. Pattern lifted from
 * SalesGPT's CONVERSATION_STAGES — a stage carries a title, an
 * instruction the agent should follow while in that stage, and an
 * ordered position in the chatbot's flow. Default seed = the 8 SalesGPT
 * stages, but each chatbot's stages are mutable per-tenant.
 */
export const AgentStage = Type.Object({
    ...BaseModelSchema,
    projectId: ApId,
    chatbotId: ApId,
    sortOrder: Type.Number(),
    stageKey: Type.String({ minLength: 1, maxLength: 32 }),
    title: Type.String({ minLength: 1, maxLength: 128 }),
    instruction: Type.String({ minLength: 1 }),
    allowedToolNames: Nullable(Type.Array(Type.String())),
    isTerminal: Type.Boolean(),
})
export type AgentStage = Static<typeof AgentStage>

export const DEFAULT_AGENT_STAGES: ReadonlyArray<{
    stageKey: string
    title: string
    instruction: string
    sortOrder: number
    isTerminal: boolean
}> = [
    {
        stageKey: 'introduction',
        title: 'Introduction',
        instruction:
            'Introduce yourself and the business by name in one short sentence. Mention how you can help. Be warm and natural — you are speaking on a phone call.',
        sortOrder: 1,
        isTerminal: false,
    },
    {
        stageKey: 'qualification',
        title: 'Qualification',
        instruction:
            'Confirm you are speaking with the right person and understand the basics of why they called. Ask one open-ended question to surface their reason for calling. Keep it conversational, not a checklist.',
        sortOrder: 2,
        isTerminal: false,
    },
    {
        stageKey: 'value_proposition',
        title: 'Value Proposition',
        instruction:
            'In one or two sentences, explain how the business can help with what they described. Focus on the specific outcome relevant to them. Avoid generic marketing copy.',
        sortOrder: 3,
        isTerminal: false,
    },
    {
        stageKey: 'needs_analysis',
        title: 'Needs Analysis',
        instruction:
            'Ask the questions you need to make the right recommendation: timing, location, budget, history with the business, anything specific the caller mentioned. One question at a time. Listen.',
        sortOrder: 4,
        isTerminal: false,
    },
    {
        stageKey: 'solution_presentation',
        title: 'Solution Presentation',
        instruction:
            'Present the option(s) that match what they need. Be specific (price, time slot, what is included). Stop after the recommendation and ask if it sounds right.',
        sortOrder: 5,
        isTerminal: false,
    },
    {
        stageKey: 'objection_handling',
        title: 'Objection Handling',
        instruction:
            'Address concerns directly without being defensive. If you cannot resolve an objection (e.g. they need to talk to a partner), acknowledge it and propose a concrete next step.',
        sortOrder: 6,
        isTerminal: false,
    },
    {
        stageKey: 'close',
        title: 'Close',
        instruction:
            'Ask for the action that completes the call: book the appointment, take the message, schedule the callback. Be specific and confirm details out loud (date/time/contact info).',
        sortOrder: 7,
        isTerminal: false,
    },
    {
        stageKey: 'end_conversation',
        title: 'End Conversation',
        instruction:
            'Thank the caller, summarize what was agreed in one sentence, and end the call politely. Do not start a new topic.',
        sortOrder: 8,
        isTerminal: true,
    },
]

export const SeedDefaultStagesRequest = Type.Object({})
export type SeedDefaultStagesRequest = Static<typeof SeedDefaultStagesRequest>

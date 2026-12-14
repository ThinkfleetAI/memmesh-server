import { describe, expect, it } from 'vitest'

import { parseGeneratedQuestions } from '../../../src/app/chatbot/agent-memory/query-index-service'

describe('parseGeneratedQuestions — what is allowed into the question index', () => {
    it('takes plain generated questions and strips list markers', () => {
        const raw = [
            '1. What kind of car does he drive?',
            '2) When did he buy it?',
            '- Who did he buy it from?',
        ].join('\n')
        expect(parseGeneratedQuestions(raw, 5)).toEqual([
            'What kind of car does he drive?',
            'When did he buy it?',
            'Who did he buy it from?',
        ])
    })

    // The whole point of the index is that it holds QUESTIONS. A statement in
    // there is matched by question-shaped queries and reintroduces exactly the
    // question-versus-memory confusion the feature exists to remove, so the
    // question mark is load-bearing rather than cosmetic.
    it('rejects statements, including the model preamble it likes to add', () => {
        const raw = [
            'Here are five questions someone might ask.',
            'He drives a Prius.',
            'What kind of car does he drive?',
        ].join('\n')
        expect(parseGeneratedQuestions(raw, 5)).toEqual(['What kind of car does he drive?'])
    })

    it('drops duplicates case-insensitively so one memory cannot flood the index', () => {
        const raw = [
            'What car does he drive?',
            'what car does he drive?',
            'WHAT CAR DOES HE DRIVE?',
            'When did he get it?',
        ].join('\n')
        expect(parseGeneratedQuestions(raw, 5)).toEqual([
            'What car does he drive?',
            'When did he get it?',
        ])
    })

    it('honours the limit — the count is a cost and a noise control, not a suggestion', () => {
        const raw = Array.from({ length: 20 }, (_, i) => `Question number ${i}?`).join('\n')
        expect(parseGeneratedQuestions(raw, 3)).toHaveLength(3)
    })

    it('drops fragments too short to be a real question', () => {
        expect(parseGeneratedQuestions('Why?\nWhat colour was the car he bought?', 5))
            .toEqual(['What colour was the car he bought?'])
    })

    it('survives empty and nullish output without throwing', () => {
        expect(parseGeneratedQuestions('', 5)).toEqual([])
        expect(parseGeneratedQuestions(undefined as unknown as string, 5)).toEqual([])
    })
})

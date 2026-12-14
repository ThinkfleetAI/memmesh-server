import { describe, it, expect } from 'vitest'

import { isCountQuestion } from '../../../src/app/chatbot/agent-memory/agent-memory-item-service'

describe('isCountQuestion — the shapes that need occurrences, not values', () => {
    // These are the real LongMemEval questions the count path exists for. All of
    // them failed by enumerating in prose and landing one short.
    it('matches the counting questions that actually fail', () => {
        for (const q of [
            'How many projects have I led or am currently leading?',
            'How many movie festivals that I attended?',
            'How many different types of citrus fruits have I used in my cocktail recipes?',
            'How many times did I bake something in the past two weeks?',
            'How many hours of jogging and yoga did I do last week?',
            'How often do I go to the gym?',
            'How much more did I spend on accommodations per night in Hawaii?',
            'What is the number of properties I viewed?',
        ]) {
            expect(isCountQuestion(q), q).toBe(true)
        }
    })
})

describe('isCountQuestion — deliberately narrow', () => {
    // A false positive turns a plain lookup into a dated occurrence list, which
    // is noisier for a question that only wants a value. Staying narrow is the
    // point, so these must NOT match.
    it('leaves ordinary lookups alone', () => {
        for (const q of [
            'What kind of dance piece did Gina perform?',
            'Where did Caroline move from 4 years ago?',
            'When did Calvin first travel to Tokyo?',
            'Who is Anthony?',
            'What is Evan’s favorite food?',
            'Does John live close to a beach or the mountains?',
            'What sports does John like besides basketball?',
        ]) {
            expect(isCountQuestion(q), q).toBe(false)
        }
    })

    it('is not fooled by the word "many" on its own', () => {
        expect(isCountQuestion('Does Dave’s shop employ a lot of people?')).toBe(false)
        expect(isCountQuestion('Has John made many friends in the group?')).toBe(false)
    })

    it('handles empty and nullish input without throwing', () => {
        expect(isCountQuestion('')).toBe(false)
        expect(isCountQuestion(undefined as unknown as string)).toBe(false)
    })

    it('is case-insensitive', () => {
        expect(isCountQuestion('HOW MANY TIMES did I bake?')).toBe(true)
    })
})

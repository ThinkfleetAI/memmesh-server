import { isTrivialPrompt } from '@activepieces/shared'
import { describe, expect, it } from 'vitest'

describe('isTrivialPrompt — skipping the recall that cannot help', () => {
    it('catches the acknowledgements automatic recall actually fires on', () => {
        // Every one of these is a real turn a user sends mid-conversation, and
        // recalling against any of them costs a full query embedding plus a
        // cross-encoder pass to retrieve whatever happens to be nearest to a
        // content-free string.
        for (const t of [
            'ok', 'okay', 'yes', 'no', 'sure', 'thanks', 'thank you',
            'yep', 'nope', 'yeah', 'nah', 'got it', 'cool', 'nice',
            'continue', 'go ahead', 'proceed', 'do it', 'keep going',
            'lgtm', 'sounds good', 'done', 'next', 'perfect',
            'hi', 'hey', 'hello', 'yo', 'bye', 'cheers',
        ]) {
            expect(isTrivialPrompt(t), t).toBe(true)
        }
    })

    it('tolerates the punctuation people actually type', () => {
        // The trailing class exists for these. A gate that only matched bare
        // words would miss most real traffic — nobody types "thanks" without
        // an exclamation mark.
        for (const t of [
            'ok.', 'thanks!', 'done???', 'sure :)', 'yes,', 'hey...',
            'LGTM', 'Ok', 'THANKS', 'yep!!', 'no?', 'great!',
        ]) {
            expect(isTrivialPrompt(t), t).toBe(true)
        }
    })

    it('treats empty input and slash commands as trivial', () => {
        expect(isTrivialPrompt('')).toBe(true)
        expect(isTrivialPrompt('   ')).toBe(true)
        expect(isTrivialPrompt(null)).toBe(true)
        expect(isTrivialPrompt(undefined)).toBe(true)
        // A slash command is an instruction to the client, not a question for
        // the memory store.
        expect(isTrivialPrompt('/reset')).toBe(true)
        expect(isTrivialPrompt('/skill deploy')).toBe(true)
    })

    it('NEVER swallows a short but substantive query', () => {
        // This is the test that matters. The alternation is anchored so it
        // cannot match a prefix — without that anchoring `no` eats `node`,
        // `k` eats `k8s`, `ok` eats `okta`, and `hi` eats `hipaa`, and each of
        // those is a query someone would genuinely send to a memory system.
        // A false positive here is invisible in production: recall silently
        // stops happening for a word nobody thought to test.
        for (const t of [
            'node', 'nodes', 'k8s', 'okta', 'hipaa', 'yolo', 'note', 'notes',
            'nginx', 'yaml', 'okr', 'okrs', 'continuity', 'nextjs',
            'coolify', 'greatly', 'nice-to-have', 'y-combinator',
            'prius', 'sup2', 'hey-api', 'donec',
        ]) {
            expect(isTrivialPrompt(t), t).toBe(false)
        }
    })

    it('does not fire on a sentence that merely starts with an ack', () => {
        // "ok" alone is noise; "ok what did we decide about the migration" is
        // a real question wearing an ack as a prefix, and dropping recall for
        // it would be a straight accuracy regression.
        expect(isTrivialPrompt('ok what did we decide about the migration')).toBe(false)
        expect(isTrivialPrompt('yes, and what about the Postgres backend?')).toBe(false)
        expect(isTrivialPrompt('thanks — can you remind me who owns billing')).toBe(false)
        expect(isTrivialPrompt('no the other one')).toBe(false)
    })
})

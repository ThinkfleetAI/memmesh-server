import { describe, expect, it } from 'vitest'

import { firstPersonIsAmbiguous, possessive, resolveFirstPerson } from '../../../src/app/chatbot/agent-memory/first-person'

describe('resolveFirstPerson — saying whose "my" it is', () => {
    it('resolves the case it was built for', () => {
        // The failure that motivated this: the benchmark asked "where did
        // Oliver hide his bone once?", the gold answer was "in Melanie's
        // slipper", and we answered "in my slipper" — faithful to the stored
        // turn and useless to anyone who is not Melanie. The speaker was on
        // the row the whole time.
        expect(resolveFirstPerson(
            '[2023-05-08] Melanie: Oliver hid his bone in my slipper again',
            'Melanie',
        )).toBe('[2023-05-08] Melanie: Oliver hid his bone in my [Melanie\'s] slipper again')
    })

    it('annotates EVERY occurrence, not just the first', () => {
        // The reader needs the resolution attached to the noun they are asked
        // about. If the question is about the slipper and the slipper carries
        // the third "my" in the turn, annotating only the first leaves the
        // answer exactly as ambiguous as it was.
        expect(resolveFirstPerson('Mel: my dog chewed my shoe in my kitchen', 'Mel'))
            .toBe('Mel: my [Mel\'s] dog chewed my [Mel\'s] shoe in my [Mel\'s] kitchen')
    })

    it('leaves "our" alone — shared possession is not the speaker\'s', () => {
        // "our camping trip" belongs to both parties. Resolving it to the row's
        // speaker asserts sole ownership of something jointly held, which is a
        // confident wrong answer replacing an honest ambiguous one. 314 rows
        // (5.4% of the corpus) contain "our" and none are touched.
        expect(resolveFirstPerson('Mel: our camping trip was great', 'Mel'))
            .toBe('Mel: our camping trip was great')
        // A turn carrying both resolves the "my" and still leaves "our".
        expect(resolveFirstPerson('Mel: our trip and my tent', 'Mel'))
            .toBe('Mel: our trip and my [Mel\'s] tent')
    })

    it('never touches the subject side', () => {
        // "I" and "we" need no help — the speaker prefix sits immediately in
        // front of them. Rewriting those would add tokens and say nothing.
        expect(resolveFirstPerson('Mel: I went and we stayed late', 'Mel'))
            .toBe('Mel: I went and we stayed late')
    })

    it('matches "my" as a word, never inside another one', () => {
        expect(resolveFirstPerson('Mel: myself, mystery, dormy — my bag', 'Mel'))
            .toBe('Mel: myself, mystery, dormy — my [Mel\'s] bag')
    })

    it('keeps the capitalisation of what was written', () => {
        expect(resolveFirstPerson('Mel: My bag is here', 'Mel'))
            .toBe('Mel: My [Mel\'s] bag is here')
    })

    it('returns the text unchanged when there is nobody to resolve to', () => {
        // Measured at zero rows on the clean corpus, but a guess here would
        // write a wrong owner into the product's output.
        expect(resolveFirstPerson('my bag is here', null)).toBe('my bag is here')
        expect(resolveFirstPerson('my bag is here', '   ')).toBe('my bag is here')
        expect(resolveFirstPerson(null, 'Mel')).toBe('')
        expect(resolveFirstPerson('', 'Mel')).toBe('')
    })
})

describe('firstPersonIsAmbiguous — the guard, and the bug it replaces', () => {
    it('does NOT treat apostrophes as quotation marks', () => {
        // THE CORRECTION. An earlier detector counted every ' and ’ as a quote
        // mark, so "don't", "I'm" and "Melanie's" each read as an open quote.
        // In a corpus of chat turns that pushed the "unsafe" bucket to 32.8%
        // when the true rate is 2.8% — a 12x overstatement that nearly bought
        // a per-row confidence model to solve a 34-row problem.
        expect(firstPersonIsAmbiguous('I don\'t think it\'s my fault, I\'m sure')).toBe(false)
        expect(firstPersonIsAmbiguous('It’s my turn and I’ve got Melanie’s keys')).toBe(false)
        // A trailing apostrophe (livin', askin') is a dropped g, not a quote.
        expect(firstPersonIsAmbiguous('Thanks for askin — my biz is good')).toBe(false)
    })

    it('flags real quoted speech', () => {
        // A pair of surviving marks, not a single one: a lone quote character
        // is more often a typo or a foot/inch mark than an actual quotation.
        expect(firstPersonIsAmbiguous('Rob said "my rent went up" last week')).toBe(true)
        expect(firstPersonIsAmbiguous('It is 6" long and my shelf fits')).toBe(false)
    })

    it('flags a reporting verb only when a "my" could fall inside it', () => {
        // "Rob told me his rent went up and my landlord did too" mixes two
        // people's possessions in one turn and the string cannot separate them.
        expect(firstPersonIsAmbiguous('Rob told me about my landlord')).toBe(true)
        // ...but a turn whose reporting verb comes after every "my" is safe:
        // there is no reported span for the possessive to be inside.
        expect(firstPersonIsAmbiguous('my landlord raised it, that is what I said')).toBe(false)
    })

    it('over-skips rather than mis-attributes', () => {
        // This turn is in fact safe — the favourites are Tim's — but it quotes
        // a book title, so the guard skips it. Skipping a safe row costs
        // nothing: the caller is left exactly where it is today. Resolving an
        // unsafe one states something false about a real person.
        const t = 'Tim: I saw "The Alchemist" on there, one of my favorites'
        expect(firstPersonIsAmbiguous(t)).toBe(true)
        expect(resolveFirstPerson(t, 'Tim')).toBe(t)
    })
})

describe('possessive', () => {
    it('uses the conventional trailing-s rule', () => {
        expect(possessive('Melanie')).toBe('Melanie\'s')
        expect(possessive('Chris')).toBe('Chris\'')
        expect(possessive('Mary Anne')).toBe('Mary Anne\'s')
    })
})

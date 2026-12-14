import { parseSpeaker } from './memory-axes'

/**
 * Infer WHO an observation is ABOUT when the caller didn't say.
 *
 * THE PROBLEM THIS EXISTS FOR
 *
 * `subject` is the field the entire behavioural surface keys on — predict,
 * profile, cohort, behaviours and what-if all resolve a memory's subject
 * before they can use it, and `buildContext` takes it as a required argument.
 * It is also optional on every write path, and almost nothing sends it: QA
 * holds ~182k memories against 98 subjects. Those memories are retrievable by
 * search and invisible to everything else, which is not a failure anyone sees
 * — the write succeeds, the search works, and the behavioural half of the
 * product is simply empty.
 *
 * Making the field REQUIRED would break every existing caller and every SDK,
 * and would turn a silent gap into a wall of 400s on the one endpoint that
 * must never reject a turn. So we infer, and we record that we inferred.
 *
 * WHY GUESSING IS SAFE HERE, AND WHERE IT ISN'T
 *
 * A wrong subject is not a wrong FACT: the memory's content is untouched and
 * still says exactly what was said. The cost of a wrong subject is that the
 * fact is filed under the wrong person, which shows up as a bad prediction or
 * a bad profile — recoverable, and visible in the console.
 *
 * The cost of NO subject is that the fact is filed under nobody and no
 * behavioural surface can ever see it. That failure is silent and permanent
 * unless a backfill goes looking. Between a recoverable visible error and a
 * silent permanent one, we take the recoverable one — but we stamp `origin`
 * and `confidence` on every inference so an operator can tell a declared
 * subject from a guessed one, and so a backfill can revisit only the guesses.
 *
 * NEVER overrides an explicit subject, and never throws: an inference failure
 * returns null and the write proceeds exactly as it does today.
 */

export type SubjectOrigin =
    /** The caller told us. Always wins. */
    | 'explicit'
    /** Speaker tag on the turn AND the turn talks about itself in first person. */
    | 'speaker-first-person'
    /** Speaker tag on the turn, but the turn may be about someone else. */
    | 'speaker'
    /** No speaker tag; attributed to the authenticated writer. */
    | 'user'

export type ResolvedSubject = {
    subject: { kind: string, externalId: string }
    origin: SubjectOrigin
    /**
     * How much to trust the ATTRIBUTION (not the fact). Consumers that would
     * act on a subject — prediction, cohorting — can set a floor; search
     * ignores it.
     */
    confidence: number
}

/**
 * First-person SINGULAR only.
 *
 * "I", "me", "my", "mine" assert something about the speaker alone. "we" and
 * "our" are shared: "our anniversary" belongs to two people, and filing it
 * under the speaker asserts sole ownership of something jointly held. That is
 * the same reasoning that keeps `our` out of first-person possessive
 * resolution — see first-person.ts — and it applies identically here.
 */
const FIRST_PERSON_SINGULAR = /\b(i|me|my|mine|i'm|i've|i'll|i'd)\b/i

/**
 * Roles that identify a human author whose id is a reasonable subject. An
 * `assistant`/`system` turn is written BY the agent and is almost never ABOUT
 * the agent, so its userId is a poor subject and gets a lower floor below.
 */
const HUMAN_ROLES = new Set(['user', 'human', 'customer', 'contact'])

/**
 * Inferred external ids are lowercased and whitespace-collapsed.
 *
 * Subject identity is exact-match on (kind, externalId), so "Melanie" and
 * "melanie " would silently become two subjects with half the history each.
 * Explicit ids are passed through untouched — the caller owns its own
 * namespace and may well be sending an opaque key that is case-significant.
 */
function normalizeInferredId(raw: string): string {
    return raw.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function resolveSubject(params: {
    explicit?: { kind: string, externalId: string }
    text: string
    role?: string
    userId?: string
}): ResolvedSubject | null {
    // 1. The caller told us. Never second-guess it.
    const kind = params.explicit?.kind?.trim()
    const externalId = params.explicit?.externalId?.trim()
    if (kind && externalId) {
        return { subject: { kind, externalId }, origin: 'explicit', confidence: 1 }
    }

    const text = params.text ?? ''

    // 2. The turn names its own speaker ("Melanie: I went camping ..."). This is
    //    the conversational corpus shape, and it is free — the name is already
    //    in the content and parseSpeaker already extracts it for the `speaker`
    //    axis. We just stopped throwing it away.
    const speaker = parseSpeaker(text)
    if (speaker != null && speaker.length > 0) {
        // Strip the speaker tag before testing for first person, so the name
        // itself can't be mistaken for the body.
        const body = text.slice(text.indexOf(':') + 1)
        const selfReferential = FIRST_PERSON_SINGULAR.test(body)
        return {
            subject: { kind: 'contact', externalId: normalizeInferredId(speaker) },
            origin: selfReferential ? 'speaker-first-person' : 'speaker',
            // A first-person turn under a speaker tag is about that speaker
            // roughly always. A third-person one ("Melanie: Oliver hid his
            // bone") is about the speaker's WORLD, and often about someone
            // else — still the best anchor we have, but not a confident one.
            confidence: selfReferential ? 0.85 : 0.6,
        }
    }

    // 3. No speaker tag. Attribute to the authenticated writer — right for the
    //    single-user assistant case that most integrations actually are, and
    //    the reason `userId` is on the params at all.
    const userId = params.userId?.trim()
    if (userId) {
        const human = HUMAN_ROLES.has((params.role ?? '').trim().toLowerCase())
        return {
            subject: { kind: 'user', externalId: userId },
            origin: 'user',
            confidence: human ? 0.5 : 0.35,
        }
    }

    // 4. Nothing to go on. The caller gets today's behaviour — a memory with no
    //    subject — and the caller is told, once, at the call site.
    return null
}

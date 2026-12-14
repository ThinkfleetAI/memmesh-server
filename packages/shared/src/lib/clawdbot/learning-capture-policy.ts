/**
 * What an agent work session is allowed to write into durable memory.
 *
 * WHY A POLICY AND NOT JUST A PROMPT
 *
 * Extraction from a *conversation* asks "what is true about this person?" and
 * the failure mode is missing a fact. Extraction from an agent *work session*
 * asks "what should we do differently next time?", and its failure mode is the
 * opposite and far more expensive: writing down a rule that is wrong, or that
 * was only ever true for five minutes on one machine.
 *
 * A memory of the second kind does not sit inert. It gets retrieved, injected,
 * and believed. "The browser tools do not work" written during an afternoon
 * when a dependency was missing becomes a constraint the agent cites against
 * itself for months after somebody fixed it — and because it reads as
 * hard-won experience, nobody thinks to go looking for it.
 *
 * So the capture rules live here, in code, as a filter every candidate must
 * pass. A prompt rule is a request that a model complies with most of the
 * time; at the volume an always-on learning loop runs at, "most of the time"
 * means a steady drip of poisoned rules. The same rules are ALSO stated in the
 * extraction prompt — asking is cheaper than filtering — but the prompt is the
 * optimisation and this is the guarantee.
 *
 * Everything here is a pure predicate over text, so it is testable without a
 * model, a database, or a network.
 */

/** Why a candidate learning was refused. Surfaced for audit, not just dropped. */
export enum LearningRejectionReason {
    /**
     * A failure caused by the machine's state rather than by the approach:
     * missing binary, unset credential, uninstalled package, wrong path after
     * a migration. The user can fix these in a minute. Written down as a
     * durable rule they outlive the problem and start shaping behaviour long
     * after the cause is gone.
     */
    ENVIRONMENT_DEPENDENT = 'environment_dependent',
    /**
     * A blanket negative claim about a tool or capability — "X is broken",
     * "cannot use Y". The single most damaging thing an autonomous writer can
     * store, because it hardens into a refusal the agent quotes back at itself
     * and it is phrased with exactly the confidence that makes it look
     * verified.
     */
    NEGATIVE_TOOL_CLAIM = 'negative_tool_claim',
    /**
     * A sequence of attempts that never actually worked, written up as though
     * it were a validated method. This is the one that does real damage: it
     * presents an untested chain of failures as guidance a future session will
     * trust and repeat, wasting the same time twice and looking authoritative
     * while it does it.
     */
    UNRESOLVED_FAILURE = 'unresolved_failure',
    /** A transient error that resolved on retry. The lesson is the retry, not the error. */
    TRANSIENT = 'transient',
    /** Too thin to be a reusable procedure — a task narrative, not a class of work. */
    ONE_OFF_NARRATIVE = 'one_off_narrative',
}

export type LearningVerdict =
    | { capture: true }
    | { capture: false, reason: LearningRejectionReason, evidence: string }

/**
 * Environment-state failures. Anchored on the STATE words rather than on the
 * tool, so "playwright is not installed" is caught and "the user prefers
 * Playwright over Puppeteer" is not.
 */
const ENVIRONMENT_RE = /\b(?:command not found|not found on (?:the )?path|no such file or directory|is not installed|isn't installed|not installed|missing (?:binary|dependency|dependencies|package|module|env(?:ironment)? var\w*)|unset (?:credential|env\w*|api[- ]?key)|permission denied|could not find (?:a )?(?:binary|executable)|ENOENT|ModuleNotFoundError|ImportError|npm ERR! 404)\b/i

/**
 * Blanket negative capability claims.
 *
 * Requires a NEGATION next to a TOOL/CAPABILITY noun, so a scoped, factual
 * observation survives ("the export endpoint returns 409 when the digest
 * matches") while a generalised verdict does not ("the export endpoint doesn't
 * work").
 */
const NEGATIVE_TOOL_RE = /\b(?:\w+[- ]?(?:tool|tools|api|apis|endpoint|command|cli|sdk|integration|feature|plugin|browser|runtime)s?)\b[^.!?\n]{0,40}\b(?:do(?:es)? not work|don'?t work|doesn'?t work|is broken|are broken|never works?|cannot be used|can'?t be used|is unusable|is unreliable|always fails?|is not supported|isn'?t supported)\b/i

/** The same claim with the negation leading. */
const NEGATIVE_TOOL_LEADING_RE = /\b(?:cannot|can'?t|unable to|impossible to)\b[^.!?\n]{0,40}\b(?:use|call|invoke|run|access)\b[^.!?\n]{0,40}\b(?:tool|api|endpoint|command|cli|sdk|browser|runtime|plugin|feature)s?\b/i

/**
 * Language that admits the session never found a working path. If any of this
 * survives into a candidate procedure, the procedure is a record of failure
 * wearing a method's clothes.
 */
const UNRESOLVED_RE = /\b(?:none of (?:these|them|which) worked|nothing worked|did ?n[o']t work in the end|still (?:broken|failing|fails|does ?n[o']t work)|gave up|could not (?:get|make) (?:it|this) (?:to )?work|couldn'?t (?:get|make) (?:it|this) (?:to )?work|unable to (?:resolve|fix|complete)|check (?:it )?manually|you'?ll need to (?:check|do) (?:this|it) (?:manually|by hand)|remains? unresolved|no working (?:method|approach|solution))\b/i

/** Transient failures that resolved by themselves. */
const TRANSIENT_RE = /\b(?:worked (?:fine )?(?:on|after) (?:a |the )?(?:retry|rerun|second|third)(?: (?:attempt|try|time|run))?|retr(?:y|ying|ied) (?:and it |then it )?(?:worked|succeeded|fixed it)|flaky|intermittent|transient (?:error|failure)|timed out once|resolved (?:itself|on its own))\b/i

/**
 * Task-narrative shape: a specific artifact rather than a class of work. Names
 * like "fix-PR-4471" or "debug-the-login-error-today" describe one afternoon.
 */
const NARRATIVE_TITLE_RE = /\b(?:fix|debug|audit|investigate|analyse|analyze|summari[sz]e|review)\b[^.!?\n]{0,40}?(?:#\d+|\bPR[- ]?#?\d+\b|\bissue[- ]?#?\d+\b|\b(?:today|yesterday|this (?:morning|afternoon|week))\b)/i

/**
 * Minimum useful length for a durable learning. Below this it cannot carry a
 * goal, a trigger and a mechanism, which are the three things that make one
 * reusable rather than decorative.
 */
export const MIN_LEARNING_CHARS = 24

function firstMatch(re: RegExp, text: string): string | null {
    const m = re.exec(text)
    return m === null ? null : m[0]
}

/**
 * Should this candidate learning be written to durable memory?
 *
 * `text` should be the full rendered candidate — for a procedure, goal plus
 * steps plus failure modes; for a failure memory, the attempted approach plus
 * why it failed plus what to try instead. Passing only a title defeats the
 * point: the disqualifying phrase is usually in the body.
 *
 * NOTE ON FAILURE MEMORIES. `isFailureMemory` relaxes exactly one rule. A
 * FAILURE-typed memory is *supposed* to describe something that did not work —
 * that is its entire job, and rejecting it for containing failure language
 * would make the type unwritable. What stays enforced for it is the part that
 * actually matters: it must still not be an environment-state artifact, still
 * not a blanket "this tool is broken" verdict, and still not a transient blip.
 * A failure memory records "this APPROACH is a dead end and here is the
 * mechanism", never "this TOOL does not work".
 */
export function shouldCaptureLearning(
    text: string | null | undefined,
    opts: { isFailureMemory?: boolean } = {},
): LearningVerdict {
    const body = (text ?? '').trim()
    if (body.length < MIN_LEARNING_CHARS) {
        return {
            capture: false,
            reason: LearningRejectionReason.ONE_OFF_NARRATIVE,
            evidence: `under ${MIN_LEARNING_CHARS} chars`,
        }
    }

    const env = firstMatch(ENVIRONMENT_RE, body)
    if (env !== null) {
        return { capture: false, reason: LearningRejectionReason.ENVIRONMENT_DEPENDENT, evidence: env }
    }

    const negTool = firstMatch(NEGATIVE_TOOL_RE, body) ?? firstMatch(NEGATIVE_TOOL_LEADING_RE, body)
    if (negTool !== null) {
        return { capture: false, reason: LearningRejectionReason.NEGATIVE_TOOL_CLAIM, evidence: negTool }
    }

    const transient = firstMatch(TRANSIENT_RE, body)
    if (transient !== null) {
        return { capture: false, reason: LearningRejectionReason.TRANSIENT, evidence: transient }
    }

    if (opts.isFailureMemory !== true) {
        const unresolved = firstMatch(UNRESOLVED_RE, body)
        if (unresolved !== null) {
            return { capture: false, reason: LearningRejectionReason.UNRESOLVED_FAILURE, evidence: unresolved }
        }
    }

    const narrative = firstMatch(NARRATIVE_TITLE_RE, body)
    if (narrative !== null) {
        return { capture: false, reason: LearningRejectionReason.ONE_OFF_NARRATIVE, evidence: narrative }
    }

    return { capture: true }
}

/**
 * The DO-NOT-CAPTURE rules as prompt text.
 *
 * Kept adjacent to the filter deliberately. Two copies of a policy drift, and
 * when they drift here the symptom is a model that keeps proposing things the
 * filter keeps silently dropping — an expensive loop that looks like it is
 * working. Anyone editing one should be looking straight at the other.
 */
export const DO_NOT_CAPTURE_PROMPT_RULES = [
    'DO NOT capture any of the following. Each becomes a self-imposed constraint',
    'that misleads a future session long after the cause is gone:',
    '',
    '  - Environment-dependent failures: missing binaries, unset credentials,',
    '    uninstalled packages, "command not found", post-migration path',
    '    mismatches. The user can fix these in a minute; they are not durable',
    '    rules about how work is done.',
    '',
    '  - Blanket negative claims about a tool or capability ("the browser tools',
    '    do not work", "X is broken", "cannot use Y"). These harden into',
    '    refusals the agent cites against itself for months after the actual',
    '    problem was fixed. A SCOPED, mechanistic observation is fine ("the',
    '    export endpoint returns 409 when the digest matches"); a verdict on the',
    '    tool is not.',
    '',
    '  - Transient errors that resolved before the session ended. If retrying',
    '    worked, the lesson is the retry pattern, not the original failure.',
    '',
    '  - One-off task narratives. "Summarise today\'s market" or "analyse this',
    '    PR" is a task, not a class of work that warrants a stored procedure.',
    '',
    '  - UNRESOLVED FAILURES WRITTEN UP AS METHOD. If the session ended without',
    '    finding something that actually worked — several things were tried,',
    '    none succeeded, the user was told to check manually — do NOT write',
    '    those attempts up as a reliable workflow or a recommended approach.',
    '    That presents an untested sequence of failures as validated guidance a',
    '    future session will trust and repeat. Either return nothing, or, only',
    '    if you are independently confident of a real working alternative,',
    '    capture ONLY that alternative — never the dead ends, and never dressed',
    '    up as best practice.',
    '',
    'If a tool failed because of setup state, capture the FIX (the install',
    'command, the config step, the env var to set) — never "this tool does not',
    'work" as a standalone constraint.',
    '',
    'Returning nothing is a legitimate outcome and is always better than',
    'returning something you are unsure of. A wrong durable rule costs more than',
    'a missed one.',
].join('\n')

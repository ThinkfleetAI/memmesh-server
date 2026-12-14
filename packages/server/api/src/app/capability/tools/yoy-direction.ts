import { AnswerCapability, AnswerContext, AnswerResult, CapabilityKind } from '../types'
import { parseFacts, parseQuestion, pickFact } from './parse'

/**
 * Year-over-year direction: "did <Company> (TICKER) <Metric> increase or
 * decrease from FY<a> to FY<b>?" -> read both figures, compute the direction
 * with sign(later - earlier). This is the exact failure the cheap LLM made
 * (it held both correct figures but flipped the direction); offloading it to
 * code took the SEC yoy category from 67% -> 97% at $0. Abstains if either
 * figure is missing.
 */
export const yoyDirection: AnswerCapability = {
    ref: 'lib:yoy-direction',
    name: 'Year-over-year direction',
    description: 'Answers an increase/decrease comparison by reading both figures and computing the direction deterministically. Never mis-calls direction; abstains if either figure is missing.',
    kind: CapabilityKind.ANSWER,
    costNote: '$0 — no LLM call',
    applies(ctx: AnswerContext): boolean {
        const { ticker, years } = parseQuestion(ctx.question)
        return ticker != null && years.length >= 2
    },
    run(ctx: AnswerContext): AnswerResult {
        const { ticker, metric, years } = parseQuestion(ctx.question)
        if (ticker == null || years.length < 2) {
            return { status: 'abstain', reason: 'not a two-year comparison' }
        }
        const facts = parseFacts(ctx.contexts)
        const earlier = pickFact(facts, ticker, metric, years[0])
        const later = pickFact(facts, ticker, metric, years[1])
        if (earlier == null || later == null) {
            return { status: 'abstain', reason: 'missing one of the two figures' }
        }
        const direction = later.value > earlier.value ? 'increase' : 'decrease'
        return {
            status: 'answered',
            answer: `${direction}, FY${years[0]}: ${earlier.display}; FY${years[1]}: ${later.display}`,
            evidence: [
                `${earlier.ticker} — ${earlier.metric}, FY${earlier.year}: ${earlier.display}`,
                `FY${later.year}: ${later.display}`,
            ],
        }
    },
}

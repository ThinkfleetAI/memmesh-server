import { AnswerCapability, AnswerContext, AnswerResult, CapabilityKind } from '../types'
import { parseFacts, parseQuestion, pickFact } from './parse'

/**
 * Single-figure 10-K lookup: "what was <Company> (TICKER) <Metric> for fiscal
 * year <Y>?" -> read the exact value from the retrieved fact. Deterministic and
 * cost-negative; abstains if the fact isn't present (routes to the LLM tail).
 * Validated at 100% on the SEC lookup category (free_tools_eval.py).
 */
export const secLookup: AnswerCapability = {
    ref: 'lib:sec-lookup',
    name: 'SEC figure lookup',
    description: 'Answers a single-figure 10-K question by reading the exact value from a retrieved fact. Abstains if the fact is not present.',
    kind: CapabilityKind.ANSWER,
    costNote: '$0 — no LLM call',
    applies(ctx: AnswerContext): boolean {
        const { ticker, years } = parseQuestion(ctx.question)
        return ticker != null && years.length === 1
    },
    run(ctx: AnswerContext): AnswerResult {
        const { ticker, metric, years } = parseQuestion(ctx.question)
        if (ticker == null || years.length < 1) {
            return { status: 'abstain', reason: 'not a single-figure lookup' }
        }
        const fact = pickFact(parseFacts(ctx.contexts), ticker, metric, years[0])
        if (fact == null) {
            return { status: 'abstain', reason: `no fact for ${ticker} ${metric} FY${years[0]}` }
        }
        return {
            status: 'answered',
            answer: fact.display,
            evidence: [`${fact.ticker} — ${fact.metric}, FY${fact.year}: ${fact.display}`],
        }
    },
}

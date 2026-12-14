import { ActivepiecesError, ErrorCode } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { MemoryFeature, MemoryPlanCode } from './billing/memory-entitlements'
import { memoryQuotaService } from './billing/memory-quota.service'

/**
 * The entitlement gate on the sync surface.
 *
 * Sync is the one paid capability the server can actually enforce. Everything
 * else a paid plan unlocks on a desktop engine — prediction, graph reasoning,
 * context assembly — is local compute on the customer's own machine, where a
 * licence check raises the cost of cheating and does nothing else. Sync is
 * different because we are the other end of the wire: a patched binary can skip
 * its own check and still get nowhere, because the SaaS is the thing being
 * asked.
 *
 * Until this existed the SaaS simply was not asking. Push, pull and bind all
 * authenticated the caller and none of them looked at the plan.
 *
 * ## Failure semantics
 *
 * A lapsed subscriber has not sent bad data. Their memories are fine and must
 * still be there when they resubscribe, so this refusal has to be
 * non-destructive in a way the per-item taxonomy cannot express — see the long
 * note in memory-sync-outcome.ts for why `retryable` and a hypothetical fifth
 * bucket both end in the row being dropped about a day later.
 *
 * So the gate runs before the batch is looked at and refuses the whole request
 * with `FEATURE_DISABLED` → HTTP 402. Three properties follow, and all three
 * are load-bearing:
 *
 *  1. **No per-item verdict is produced.** The engine gets no ids back at all,
 *     so it cannot mark anything `conflict`. Its push loop's error arm parks the
 *     whole batch on a backoff with `sync_status` still `pending`, and that path
 *     has no attempt cap — unlike `retryable`, which expires after
 *     `RETRY_MAX_ATTEMPTS`.
 *  2. **Nothing is written server-side.** No row, no ledger entry, no attempt
 *     counter. A replay of the identical batch after the plan is restored is
 *     indistinguishable from a first attempt.
 *  3. **402 is distinguishable.** Not 200-with-rejections (malformed), not 5xx
 *     (try again later), not 403 (which is what the authz layer returns and
 *     what an unbindable project already means to the engine).
 *
 * ## Why the message is rewritten
 *
 * {@link memoryQuotaService.assertEntitled} raises the generic "feature X is not
 * enabled on your plan". For sync that is the wrong message twice over: it names
 * a feature code instead of a plan, and it leaves the user to guess whether the
 * data they can no longer push still exists. Same error code, same status, same
 * machinery — better words.
 */

/**
 * Lowest plan that includes sync. Mirrors the engine's own answer:
 * `license::Feature::Sync::min_tier()` is `LicenseTier::Pro`, whose canonical
 * Lago plan code is `memory-starter` (crates/license/src/features.rs,
 * `LAGO_PLAN_CODES`). Client-side refusal and server-side refusal name the same
 * plan; if the product moves sync up or down a tier, both sides move together.
 */
export const SYNC_MIN_PLAN_CODE = MemoryPlanCode.STARTER

/** Human name for {@link SYNC_MIN_PLAN_CODE}, as it appears on the pricing page. */
export const SYNC_MIN_PLAN_NAME = 'Starter'

/**
 * The refusal a lapsed subscriber sees. Names the plan, and says in as many
 * words that the queued memories are safe — the whole point of refusing this
 * way rather than per-item.
 */
export const SYNC_NOT_ENTITLED_MESSAGE =
    `Memory sync ("${MemoryFeature.SYNC}") is not included in your plan. ` +
    `Syncing memories to the cloud requires the ${SYNC_MIN_PLAN_NAME} plan ` +
    `(${SYNC_MIN_PLAN_CODE}) or higher — upgrade at https://billing.thinkfleet.ai. ` +
    'Nothing was written and nothing was rejected: memories already queued on ' +
    'this device stay pending and will sync as soon as the plan is active.'

/**
 * Assert the platform is on a plan that includes sync.
 *
 * Throws `FEATURE_DISABLED` (→ 402) when it is not. Delegates the actual
 * entitlement lookup to {@link memoryQuotaService} so there is exactly one place
 * that knows how to ask Lago — including its fail-soft behaviour when Lago is
 * unreachable, which for this feature means "allow" (see
 * MEMORY_DEFAULT_BOOLEAN_FEATURES).
 */
export async function assertSyncEntitled(
    log: FastifyBaseLogger,
    platformId: string,
): Promise<void> {
    try {
        await memoryQuotaService(log).assertEntitled(platformId, MemoryFeature.SYNC)
    }
    catch (err) {
        if (
            err instanceof ActivepiecesError
            && err.error.code === ErrorCode.FEATURE_DISABLED
        ) {
            log.info(
                { platformId, feature: MemoryFeature.SYNC },
                '[memorySync] refused: platform is not on a plan that includes sync',
            )
            throw new ActivepiecesError({
                code: ErrorCode.FEATURE_DISABLED,
                params: { message: SYNC_NOT_ENTITLED_MESSAGE },
            })
        }
        throw err
    }
}

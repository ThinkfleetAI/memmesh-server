import { cryptoUtils } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    ErrorCode,
    isNil,
    UserIdentityProvider,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

import { authenticationService } from '../authentication/authentication.service'
import { userIdentityService } from '../authentication/user-identity/user-identity-service'
import { emailService } from '../helper/email/email-service'
import { userService } from '../user/user-service'

import { licenseActivationCodeService } from './license-activation-code-service'

/**
 * Self-serve account registration for the local engine.
 *
 * ## Why this exists
 *
 * `POST /v1/license/codes` already mints activation codes, but it requires an
 * authenticated platform admin who already holds the on-device entitlement.
 * That is fine for provisioning an enterprise self-host; it is useless as an
 * on-ramp, because a person who has just installed the binary has no account
 * to authenticate with. This service is the missing first step: an email
 * address in, an activation code out, and a free account created along the
 * way if there was not one already.
 *
 * ## An account and a licence key are the same thing at two trust boundaries
 *
 * The account is how we know who someone is and how we can revoke them. The
 * signed JWT their code redeems for is how their engine knows its entitlements
 * when it is offline. Registration is what connects the two, once.
 *
 * ## A free account is worth having, not a toll
 *
 * The account created here is a real one: same user, same platform, same
 * project as a web sign-up, so upgrading to a paid tier later is a click on
 * an existing account rather than a migration. It is deliberately NOT a
 * lightweight "engine account" in a side table — a second identity regime
 * would guarantee that every paying customer eventually has two.
 *
 * ## Why it is safe to leave unauthenticated
 *
 * The endpoint's only effect is to send an email. It returns no token, no key
 * and no account id, so submitting someone else's address gets *them* an
 * email and gets the sender nothing. The code is short-lived and single-use,
 * and possession of it is what proves control of the mailbox — the same
 * property an OTP has. It is also rate-limited at the route.
 *
 * A consequence worth stating: because the account is created with an
 * unusable random password, the *console* is reached through the normal
 * password-reset flow. The engine never needs it.
 */

/** Codes emailed to a human need longer than the 10-minute default: they have
 *  to survive mail delivery, a spam folder check, and a walk to the terminal. */
const EMAILED_CODE_TTL_MINUTES = 30

export type RegisterAccountParams = {
    email: string
    /** Hostname of the machine that asked, so the email can say which one.
     *  Display-only; never used for validation. */
    machineLabel?: string | null
}

export type RegisterAccountResult = {
    email: string
    expiresAt: string
    /** Populated ONLY when `AP_MEMORY_ACTIVATION_CODE_IN_RESPONSE=true`.
     *  For local dev, CI, and air-gapped self-host installs with no mail
     *  relay. Never set in production, where the email round-trip is the
     *  proof of address ownership that makes the endpoint safe. */
    code: string | null
}

/** Returning the code in the HTTP response defeats the email-ownership proof,
 *  so it is opt-in per deployment and off unless explicitly switched on. */
export function activationCodeIsReturnedInResponse(): boolean {
    return process.env.AP_MEMORY_ACTIVATION_CODE_IN_RESPONSE === 'true'
}

export type LicenseAccountService = {
    registerAndSendCode(params: RegisterAccountParams): Promise<RegisterAccountResult>
    markVerifiedAfterRedeem(userId: string): Promise<void>
}

export const licenseAccountService = (log: FastifyBaseLogger): LicenseAccountService => ({
    /**
     * Find or create a free account for `email`, mint a single-use activation
     * code for it, and email the code.
     *
     * Idempotent from the caller's point of view: registering an address that
     * already has an account issues a fresh code for that account rather than
     * failing. "You already have an account" is not an error the person asking
     * can act on, and telling them would also turn this endpoint into an
     * account-existence oracle.
     */
    async registerAndSendCode(
        params: RegisterAccountParams,
    ): Promise<RegisterAccountResult> {
        const email = params.email.toLowerCase().trim()

        const { userId, platformId } = await findOrCreateFreeAccount(email, log)

        const minted = await licenseActivationCodeService(log).mint({
            platformId,
            userId,
            // Self-serve registration is free-tier desktop, always. Elevated
            // tiers come from a purchase or from a super admin using
            // `POST /v1/license/codes`; a public endpoint must never be able
            // to mint itself an enterprise licence.
            intendedPlanTier: 'free',
            intendedEnvironment: 'desktop',
            intendedMemoryCap: 500,
            intendedFeatures: [],
            intendedLabel: params.machineLabel ?? null,
            ttlMinutes: EMAILED_CODE_TTL_MINUTES,
        })

        // Fail-soft on delivery. The code is already minted and valid; a
        // Mailgun outage should not lose it, and on deployments with no relay
        // configured the sender no-ops by design.
        try {
            await emailService(log).sendEngineActivationCode({
                to: email,
                code: minted.code,
                machineLabel: params.machineLabel ?? null,
                expiresAt: minted.row.expiresAt,
            })
        }
        catch (err) {
            log.error({ err, email }, 'license register: activation email failed to send')
        }

        return {
            email,
            expiresAt: minted.row.expiresAt,
            code: activationCodeIsReturnedInResponse() ? minted.code : null,
        }
    },

    /**
     * Mark the account's email verified because a code delivered to it was
     * redeemed.
     *
     * Possession of the emailed code proves control of the mailbox — exactly
     * what an OTP proves — so redeeming one is a verification event. Without
     * this, a person who registered from the CLI would hold an account the
     * console still treats as unverified, which is the sort of seam that
     * turns "upgrade is a click" back into a support ticket.
     *
     * Fail-soft: a licence activation must never fail because a bookkeeping
     * update did.
     */
    async markVerifiedAfterRedeem(userId: string): Promise<void> {
        try {
            const user = await userService.get({ id: userId })
            if (isNil(user)) return
            await userIdentityService(log).verifyIfNotAlready(user.identityId)
        }
        catch (err) {
            log.warn({ err, userId }, 'license activate: could not mark identity verified')
        }
    },
})

/**
 * Resolve the user + platform for `email`, creating a free account if the
 * address is new.
 *
 * The create path mirrors what `federatedAuthn` already does for a
 * first-time Google sign-in: a real sign-up with a random unusable password.
 * That keeps one identity regime rather than two, and leaves password reset
 * as the (correct, email-proving) way to get a console password later.
 */
async function findOrCreateFreeAccount(
    email: string,
    log: FastifyBaseLogger,
): Promise<{ userId: string, platformId: string }> {
    const existing = await userIdentityService(log).getIdentityByEmail(email)

    if (!isNil(existing)) {
        const resolved = await resolveUserAndPlatform(existing.id)
        if (!isNil(resolved)) return resolved
        // An identity with no user row on any platform — possible for an
        // invited-but-never-provisioned address. Fall through to sign-up,
        // which will fail on EXISTING_USER and be handled below.
        log.warn({ email }, 'license register: identity exists with no platform; retrying as sign-up')
    }

    try {
        const created = await authenticationService(log).signUp({
            email,
            // Unusable by construction: nobody knows it, including us. The
            // account is reached through password reset, which proves the
            // mailbox again.
            password: await cryptoUtils.generateRandomPassword(),
            firstName: 'ThinkFleet',
            lastName: 'Memory',
            // Registering for a licence is not consent to product analytics.
            // Engine telemetry has its own separate, opt-in consent on the
            // device; conflating the two would make the notice a lie.
            trackEvents: false,
            newsLetter: false,
            provider: UserIdentityProvider.EMAIL,
            platformId: null,
            editionSlug: null,
        })
        if (isNil(created.platformId)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { message: 'sign-up produced no platform' },
            })
        }
        return { userId: created.id, platformId: created.platformId }
    }
    catch (err) {
        // Lost a race with a concurrent registration for the same address.
        // Re-resolve rather than surfacing an error the caller cannot act on.
        const isExistingUser =
            err instanceof ActivepiecesError && err.error.code === ErrorCode.EXISTING_USER
        if (!isExistingUser) throw err

        const identity = await userIdentityService(log).getIdentityByEmail(email)
        const resolved = isNil(identity) ? null : await resolveUserAndPlatform(identity.id)
        if (isNil(resolved)) throw err
        return resolved
    }
}

/**
 * Pick the platform this identity's engine licence should hang off.
 *
 * An identity can belong to several platforms (their own, plus any they were
 * invited to). The oldest user row is their own personal platform — invited
 * memberships are always created later — and that is the one a personal
 * desktop install belongs to. Attaching a desktop licence to an employer's
 * platform they happen to have been invited to would be worse than wrong; it
 * would put a personal machine under someone else's revocation control.
 */
async function resolveUserAndPlatform(
    identityId: string,
): Promise<{ userId: string, platformId: string } | null> {
    // `getByIdentityId` rather than `getUsersByIdentityId`: only the former
    // returns `created`, and ordering by it is the whole point. Ids are
    // nanoids, so sorting by id would pick an arbitrary platform.
    const users = await userService.getByIdentityId({ identityId })
    const withPlatform = users
        .filter((u) => !isNil(u.platformId))
        .sort((a, b) => a.created.localeCompare(b.created))
    const chosen = withPlatform[0]
    if (isNil(chosen) || isNil(chosen.platformId)) return null
    return { userId: chosen.id, platformId: chosen.platformId }
}

import { AppSystemProp, securityAccess } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    ErrorCode,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
    UserPrincipal,
} from '@activepieces/shared'
import { RateLimitOptions } from '@fastify/rate-limit'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'

import { system } from '../helper/system/system'
import { billingSyncService } from './billing-sync-service'
import { lagoBillingBridge } from '../flobyte/billing/lago-billing-bridge.service'
import { licenseAccountService } from './license-account-service'
import { licenseActivationCodeService } from './license-activation-code-service'
import { licenseKeyService } from './license-key-service'
import { licenseSigningService } from './license-signing-service'
import { activationGrantFor } from './activation-grant'
import { platformLicenseStateService } from './platform-license-state-service'
import { platformService } from '../platform/platform.service'
import { userService } from '../user/user-service'
import { floByteBillingService } from '../flobyte/billing/billing.service'
import { MemoryFeature } from '../chatbot/agent-memory/billing/memory-entitlements'
import { memoryQuotaService } from '../chatbot/agent-memory/billing/memory-quota.service'
import { emailService } from '../helper/email/email-service'

/**
 * Super-admin preHandler — applied to every admin-tier license
 * route. Platform-admin permission is not enough; only true super
 * admins can issue / revoke / sync billing because they handle
 * cross-tenant subscription state.
 */
const requireSuperAdmin = async (req: { principal: unknown }) => {
    const principal = req.principal as UserPrincipal
    if (!principal?.isSuperAdmin) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHORIZATION,
            params: { message: 'Super admin access required' },
        })
    }
}

/**
 * Phase 7a — engine license HTTP surface.
 *
 * Three endpoints, all unauthenticated by tenant (license keys are
 * their own credential):
 *
 *   POST /validate-key   exchange raw key → short-lived JWT (engine boot)
 *   POST /refresh        exchange old JWT → new JWT (engine refresh)
 *   POST /admin/issue    create a new license key (operator endpoint;
 *                        requires the platform key, not a project key)
 *
 * The Rust engine validates the JWT against its embedded public key,
 * so this controller is the one place where the private key lives.
 */
export const licenseController: FastifyPluginAsyncTypebox = async (app) => {
    // Engine boot path. Customer's local desktop or self-host engine
    // pastes its license key into config; on startup the engine
    // POSTs the key here and receives a JWT.
    app.post('/validate-key', ValidateKeyRoute, async (req, reply) => {
        const result = await licenseKeyService(req.log).validateAndIssueToken(
            req.body.licenseKey,
        )
        if (!result) {
            return reply.code(401).send({
                message: 'license key invalid, revoked, or expired',
            })
        }
        const claims = licenseSigningService.decodeUnsafe(result.token)
        return {
            token: result.token,
            planTier: result.row.planTier,
            environment: result.row.environment,
            memoryCap: Number(result.row.memoryCap),
            features: result.row.features,
            nextRefreshAt: claims
                ? licenseSigningService.nextRefreshIso(claims)
                : null,
        }
    })

    // Engine periodic refresh path. Engine sends its current jti
    // (from the JWT it has) and we re-sign with the latest claims
    // off the license_key row. Subscription changes since last
    // refresh propagate here.
    app.post('/refresh', RefreshRoute, async (req, reply) => {
        const fresh = await licenseKeyService(req.log).refresh(req.body.jti)
        if (!fresh) {
            return reply.code(401).send({
                message: 'license revoked or expired since last refresh',
            })
        }
        const claims = licenseSigningService.decodeUnsafe(fresh)
        return {
            token: fresh,
            nextRefreshAt: claims
                ? licenseSigningService.nextRefreshIso(claims)
                : null,
        }
    })

    // Self-serve mint: an authenticated user generates a one-time
    // activation code their engine install will exchange for a license
    // key. Defaults to free-tier desktop claims; super admins can
    // override to mint enterprise-tier codes for self-hosted deploys.
    app.post('/codes', MintActivationCodeRoute, async (req) => {
        const principal = req.principal as UserPrincipal
        const isSuper = !!principal.isSuperAdmin
        // Non-super users must hold the on-device entitlement before they can
        // mint a desktop activation code. Super admins bypass (used for
        // enterprise self-host provisioning).
        if (!isSuper) {
            await memoryQuotaService(req.log).assertEntitled(
                principal.platform.id,
                MemoryFeature.ON_DEVICE,
            )
        }
        // What the caller is ENTITLED to, not a constant. See
        // `activationGrantFor` for the rule and why it changed.
        //
        // `platform_license_state` is the source: the hourly job in
        // license-reconcile-module re-derives it from Lago, so this reads what
        // the platform bills against rather than forming a second opinion.
        const state = await platformLicenseStateService(req.log).get(principal.platform.id)
        const grant = activationGrantFor({
            state,
            isSuper,
            requested: {
                planTier: req.body.intendedPlanTier,
                environment: req.body.intendedEnvironment,
                memoryCap: req.body.intendedMemoryCap,
                features: req.body.intendedFeatures,
            },
        })
        const intendedPlanTier = grant.planTier
        const intendedEnvironment = grant.environment
        const intendedMemoryCap = grant.memoryCap
        const intendedFeatures = grant.features
        const result = await licenseActivationCodeService(req.log).mint({
            platformId: principal.platform.id,
            userId: principal.id,
            intendedPlanTier,
            intendedEnvironment,
            intendedMemoryCap,
            intendedFeatures,
            intendedLabel: req.body.intendedLabel ?? null,
            ttlMinutes: req.body.ttlMinutes,
        })
        return {
            code: result.code,
            expiresAt: result.row.expiresAt,
            intendedPlanTier: result.row.intendedPlanTier,
            intendedEnvironment: result.row.intendedEnvironment,
            intendedMemoryCap: Number(result.row.intendedMemoryCap),
            intendedFeatures: result.row.intendedFeatures,
        }
    })

    // Engine self-registration: takes the activation code printed by
    // the UI plus a device fingerprint, returns a long-lived license
    // key bound to that user + device. Public route because the
    // engine doesn't carry user auth — the activation code IS the
    // proof of ownership (short-lived, single-use).
    app.post('/register', RegisterRoute, async (req, reply) => {
        const result = await licenseActivationCodeService(req.log).redeem({
            code: req.body.code,
            deviceFingerprint: req.body.deviceFingerprint,
            deviceName: req.body.deviceName ?? null,
        })
        if (!result) {
            return reply.code(400).send({
                message: 'activation code invalid, expired, or already used',
            })
        }
        return {
            licenseKey: result.rawKey,
            licenseKeyId: result.licenseKeyId,
            planTier: result.planTier,
            environment: result.environment,
            memoryCap: result.memoryCap,
            features: result.features,
        }
    })

    // ── Self-serve account registration + engine activation ───────────
    //
    // Together these are the on-ramp. `account/register` creates a free
    // account and emails a code; `activate` redeems it for a signed JWT the
    // engine can verify offline. Both public — the emailed code is the
    // credential, exactly as on `/register` above.

    app.post('/account/register', AccountRegisterRoute, async (req) => {
        const result = await licenseAccountService(req.log).registerAndSendCode({
            email: req.body.email,
            machineLabel: req.body.machine_label ?? null,
        })
        // Deliberately uniform whether or not the account already existed. A
        // different response would turn this into an oracle for which
        // addresses have ThinkFleet accounts.
        //
        // `status` reports what actually happened to the mail, which is NOT
        // the same question. It used to be the literal string 'sent' whether
        // or not a relay existed: on a deployment with no Mailgun credentials
        // the service logged "Email not configured, skipping activation code
        // email", returned, and the caller was told 'sent'. The user then
        // waited for a message that was never going to arrive, and the only
        // evidence was a line in the server log.
        //
        // Reporting the relay's state is not the account oracle above — it is
        // a property of the SERVER, identical for every address, and an
        // operator cannot fix what the API insists is working.
        const delivered = emailService(req.log).isEmailConfigured()
        return {
            status: delivered ? 'sent' : 'not_sent_no_mail_relay',
            email: result.email,
            expiresAt: result.expiresAt,
            // Absent in production; present only on deployments that opted
            // into returning it because they have no mail relay.
            ...(result.code ? { code: result.code } : {}),
        }
    })

    // The engine's activation call. Speaks the engine's snake_case wire shape
    // (`machine_fingerprint` / `machine_label`) rather than this codebase's
    // camelCase, because that shape already shipped in
    // `crates/license/src/activate.rs`. Translating at the boundary is the
    // discipline the memory-sync fix settled on: adapt at the wire rather
    // than letting two sides drift toward each other.
    //
    // Unlike `/register`, this returns a signed JWT as well as the durable
    // key — which is the whole point. The JWT is what lets an offline install
    // know its entitlements; a key alone leaves the engine unable to work out
    // its own tier without a second round-trip it may not be able to make.
    app.post('/activate', ActivateRoute, async (req, reply) => {
        const redeemed = await licenseActivationCodeService(req.log).redeem({
            code: req.body.code,
            deviceFingerprint: req.body.machine_fingerprint,
            deviceName: req.body.machine_label ?? null,
        })
        if (!redeemed) {
            return reply.code(400).send({
                message: 'activation code invalid, expired, or already used',
            })
        }

        // Exchange the key just minted for the JWT. Routing through
        // `validateAndIssueToken` rather than signing inline keeps one place
        // that decides what a licence's claims are, so a revoked or expired
        // key cannot produce a token by a second route.
        const issued = await licenseKeyService(req.log).validateAndIssueToken(
            redeemed.rawKey,
        )
        if (!issued) {
            req.log.error(
                { licenseKeyId: redeemed.licenseKeyId },
                'license activate: freshly issued key failed validation',
            )
            return reply.code(500).send({ message: 'could not issue a license token' })
        }

        const claims = licenseSigningService.decodeUnsafe(issued.token)

        // Redeeming a code that was emailed to the address proves control of
        // the mailbox, so the account counts as verified now. Fail-soft.
        await licenseAccountService(req.log).markVerifiedAfterRedeem(
            issued.row.customerId,
        )

        return {
            token: issued.token,
            tier: issued.row.planTier,
            memory_cap: Number(issued.row.memoryCap),
            features: issued.row.features,
            expires_at: claims
                ? new Date(claims.exp * 1000).toISOString()
                : new Date().toISOString(),
            // The durable credential. The engine keeps it beside the JWT as
            // its recovery path for a token too stale to refresh by jti.
            license_key: redeemed.rawKey,
            customer_id: issued.row.customerId,
        }
    })

    // Operator-only: mint a new license key for a customer. Returns
    // the raw key exactly once — never retrievable again, by design.
    app.post('/admin/issue', AdminIssueRoute, async (req) => {
        const result = await licenseKeyService(req.log).issue({
            platformId: req.principal.platform.id,
            customerId: req.body.customerId,
            planTier: req.body.planTier,
            environment: req.body.environment,
            memoryCap: req.body.memoryCap,
            features: req.body.features ?? [],
            hostBinding: req.body.hostBinding ?? null,
            expiresAt: req.body.expiresAt ?? null,
            label: req.body.label ?? null,
        })
        return {
            id: result.row.id,
            rawKey: result.rawKey,
            keyPreview: result.row.keyPreview,
            planTier: result.row.planTier,
            environment: result.row.environment,
            memoryCap: Number(result.row.memoryCap),
            features: result.row.features,
            created: result.row.created,
        }
    })

    // Operator: list issued keys for a customer.
    app.get('/admin/keys', AdminListRoute, async (req) => {
        const rows = await licenseKeyService(req.log).list(
            req.principal.platform.id,
            req.query.customerId,
        )
        return rows.map((row) => ({
            id: row.id,
            customerId: row.customerId,
            keyPreview: row.keyPreview,
            planTier: row.planTier,
            environment: row.environment,
            memoryCap: Number(row.memoryCap),
            features: row.features,
            label: row.label,
            expiresAt: row.expiresAt,
            revokedAt: row.revokedAt,
            lastUsedAt: row.lastUsedAt,
            created: row.created,
        }))
    })

    app.post('/admin/revoke/:id', AdminRevokeRoute, async (req, reply) => {
        const ok = await licenseKeyService(req.log).revoke(req.params.id)
        if (!ok) return reply.code(404).send({ message: 'license not found' })
        return reply.code(204).send()
    })

    // ── Phase 7b — per-platform license state (multi-tenant SaaS) ──
    // These rows are what the Rust engine reads on every Save when
    // MEMORY_LICENSE_MODE=tenant_table. Source of truth for the
    // memory cap + feature flags each platform gets.

    app.get('/admin/platforms', AdminListPlatformsRoute, async (req) => {
        const rows = await platformLicenseStateService(req.log).list()
        return rows.map(rowToWire)
    })

    app.get('/admin/platforms/:platformId', AdminGetPlatformRoute, async (req, reply) => {
        const row = await platformLicenseStateService(req.log).get(req.params.platformId)
        if (!row) return reply.code(404).send({ message: 'platform license state not set' })
        return rowToWire(row)
    })

    // NOTE: there is no manual upsert HTTP route. Plan tier, cap,
    // and features are sourced exclusively from billing.thinkfleet.ai
    // via the sync-from-billing endpoint below. Operators cannot
    // edit them by hand; billing is the single source of truth.

    app.post('/admin/platforms/:platformId/revoke', AdminPlatformRevokeRoute, async (req, reply) => {
        const ok = await platformLicenseStateService(req.log).revoke(req.params.platformId)
        if (!ok) return reply.code(404).send({ message: 'platform license state not set' })
        return reply.code(204).send()
    })

    app.post('/admin/platforms/:platformId/restore', AdminPlatformRestoreRoute, async (req, reply) => {
        const ok = await platformLicenseStateService(req.log).restore(req.params.platformId)
        if (!ok) return reply.code(404).send({ message: 'platform license state not set' })
        return reply.code(204).send()
    })

    // ── Billing sync (Phase 7c) ────────────────────────────────────
    // Pull plan tier + cap + features from billing.thinkfleet.ai
    // (Lago) and upsert into platform_license_state. This is the
    // operator-triggered version; periodic + webhook-triggered
    // sync lands next.
    app.post('/admin/platforms/:platformId/sync-from-billing', AdminBillingSyncRoute, async (req) => {
        // PLATFORM-keyed: the Lago customer external_id IS the platformId
        // (MemMesh's dedicated Lago org). No customer id to supply.
        return billingSyncService(req.log).syncPlatform(req.params.platformId)
    })

    // One-off backfill: provision an EXISTING platform (created before
    // the Lago provisioning hook landed) into Lago. Idempotent — if
    // the Lago customer already exists, it's left alone.
    app.post('/admin/platforms/:platformId/backfill-into-lago', AdminLagoBackfillRoute, async (req, reply) => {
        const platformId = req.params.platformId
        try {
            const platform = await platformService.getOneOrThrow(platformId)
            const owner = await userService.getMetaInformation({ id: platform.ownerId })
            if (!owner) {
                return reply.code(404).send({ message: 'platform owner not found' })
            }
            const plan = await floByteBillingService(req.log).getOrCreateForPlatform(platformId)
            await lagoBillingBridge(req.log).provisionFromInitialPlan({
                platformId,
                owner,
                planName: plan.plan,
                stripeCustomerId: plan.stripeCustomerId,
            })
            return {
                platformId,
                ownerEmail: owner.email,
                planName: plan.plan,
                stripeCustomerId: plan.stripeCustomerId,
                message: 'Lago provision attempted (check API logs for result; provision is fail-soft).',
            }
        }
        catch (err) {
            req.log.error({ err, platformId }, 'lago backfill failed')
            return reply.code(500).send({
                message: err instanceof Error ? err.message : 'backfill failed',
            })
        }
    })
}

function rowToWire(row: {
    platformId: string
    planTier: string
    memoryCap: string
    features: string[]
    hostBinding: string | null
    expiresAt: string | null
    revokedAt: string | null
    updated: string
}) {
    return {
        platformId: row.platformId,
        planTier: row.planTier,
        memoryCap: Number(row.memoryCap),
        features: row.features,
        hostBinding: row.hostBinding,
        expiresAt: row.expiresAt,
        revokedAt: row.revokedAt,
        updated: row.updated,
    }
}

const MintActivationCodeRoute = {
    config: {
        // Authenticated user (any platform user) can mint a self-serve
        // code for their own free-tier desktop install. Super admins
        // can additionally override the plan / environment / cap.
        security: securityAccess.platformAdminOnly([
            PrincipalType.USER,
        ]),
    },
    schema: {
        tags: ['license'],
        description: 'Mint a one-time activation code the caller will paste into a local engine install. Default: free-tier desktop, 10-min TTL. Super admins can elevate tier / cap / features / environment.',
        body: Type.Object({
            ttlMinutes: Type.Optional(Type.Number({ minimum: 1, maximum: 60 })),
            intendedPlanTier: Type.Optional(Type.Union([
                Type.Literal('free'),
                Type.Literal('pro'),
                Type.Literal('team'),
                Type.Literal('enterprise'),
            ])),
            intendedEnvironment: Type.Optional(Type.Union([
                Type.Literal('desktop'),
                Type.Literal('self_host_saas'),
                Type.Literal('thinkfleet_saas'),
            ])),
            intendedMemoryCap: Type.Optional(Type.Number({ minimum: 1 })),
            intendedFeatures: Type.Optional(Type.Array(Type.String())),
            intendedLabel: Type.Optional(Type.String()),
        }),
    },
}

const RegisterRoute = {
    config: {
        // No tenant auth — the activation code IS the credential.
        security: securityAccess.public(),
    },
    schema: {
        tags: ['license'],
        description: 'Engine self-registration: redeem an activation code + device fingerprint for a long-lived license key. Public route; the code is the proof of ownership.',
        body: Type.Object({
            code: Type.String({ minLength: 8, maxLength: 32 }),
            deviceFingerprint: Type.String({ minLength: 8, maxLength: 128 }),
            deviceName: Type.Optional(Type.String({ maxLength: 255 })),
        }),
    },
}

/** Registration and activation are unauthenticated and cause email to be
 *  sent, so they carry the same rate limit as sign-up. Without one, the
 *  registration endpoint is a mail cannon pointed at arbitrary addresses. */
const publicEngineRateLimit: RateLimitOptions = {
    max: Number.parseInt(
        system.getOrThrow(AppSystemProp.API_RATE_LIMIT_AUTHN_MAX),
        10,
    ),
    timeWindow: system.getOrThrow(AppSystemProp.API_RATE_LIMIT_AUTHN_WINDOW),
}

const AccountRegisterRoute = {
    config: {
        // Public: the person registering has no account yet — that is the
        // entire point. The endpoint's only effect is to send an email, so
        // the worst an abuser achieves is mailing a stranger, which the rate
        // limit bounds.
        security: securityAccess.public(),
        rateLimit: publicEngineRateLimit,
    },
    schema: {
        tags: ['license'],
        description:
            'Self-serve: create a free account for this email if it has none, and email a single-use activation code. Returns no credential — the code arrives by email, which is what proves the address belongs to the caller.',
        body: Type.Object({
            email: Type.String({ format: 'email', minLength: 3, maxLength: 320 }),
            // snake_case to match the engine's already-shipped wire shape.
            machine_label: Type.Optional(Type.String({ maxLength: 255 })),
        }),
    },
}

const ActivateRoute = {
    config: {
        // The activation code IS the credential.
        security: securityAccess.public(),
        rateLimit: publicEngineRateLimit,
    },
    schema: {
        tags: ['license'],
        description:
            'Engine activation: redeem an activation code plus a machine fingerprint for a signed licence JWT (verifiable offline) and the durable licence key. Body and response are snake_case to match the engine wire shape.',
        body: Type.Object({
            code: Type.String({ minLength: 8, maxLength: 32 }),
            machine_fingerprint: Type.String({ minLength: 8, maxLength: 128 }),
            machine_label: Type.Optional(Type.String({ maxLength: 255 })),
        }),
    },
}

const ValidateKeyRoute = {
    config: {
        // License key is itself the credential; no tenant gate.
        security: securityAccess.public(),
    },
    schema: {
        tags: ['license'],
        description: 'Exchange a raw license key for a short-lived engine JWT. Called by the Rust engine on startup.',
        body: Type.Object({
            licenseKey: Type.String({ minLength: 8, maxLength: 256 }),
        }),
    },
}

const RefreshRoute = {
    config: {
        security: securityAccess.public(),
    },
    schema: {
        tags: ['license'],
        description: 'Refresh an engine JWT. Engine sends the jti from its current token; we re-sign with the latest claims.',
        body: Type.Object({
            jti: Type.String({ minLength: 8, maxLength: 64 }),
        }),
    },
}

const AdminIssueRoute = {
    config: {
        security: securityAccess.platformAdminOnly([
            PrincipalType.USER,
            PrincipalType.SERVICE,
        ]),
        preHandler: requireSuperAdmin,
    },
    schema: {
        tags: ['license'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Super-admin: mint a new license key for a customer. Raw key returned ONCE — store it safely.',
        body: Type.Object({
            customerId: Type.String({ minLength: 1, maxLength: 255 }),
            planTier: Type.Union([
                Type.Literal('free'),
                Type.Literal('pro'),
                Type.Literal('team'),
                Type.Literal('enterprise'),
            ]),
            environment: Type.Union([
                Type.Literal('desktop'),
                Type.Literal('self_host_saas'),
                Type.Literal('thinkfleet_saas'),
            ]),
            memoryCap: Type.Number({ minimum: 1 }),
            features: Type.Optional(Type.Array(Type.String())),
            hostBinding: Type.Optional(Type.String()),
            expiresAt: Type.Optional(Type.String()),
            label: Type.Optional(Type.String()),
        }),
    },
}

const AdminListRoute = {
    config: {
        security: securityAccess.platformAdminOnly([
            PrincipalType.USER,
            PrincipalType.SERVICE,
        ]),
        preHandler: requireSuperAdmin,
    },
    schema: {
        tags: ['license'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Super-admin: list all license keys issued to a customer.',
        querystring: Type.Object({
            customerId: Type.String({ minLength: 1 }),
        }),
    },
}

const AdminRevokeRoute = {
    config: {
        security: securityAccess.platformAdminOnly([
            PrincipalType.USER,
            PrincipalType.SERVICE,
        ]),
        preHandler: requireSuperAdmin,
    },
    schema: {
        tags: ['license'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Super-admin: revoke a license key. Existing JWTs continue working until their natural exp; the next /refresh call will fail.',
        params: Type.Object({
            id: Type.String({ minLength: 8 }),
        }),
    },
}

const PlatformAdminSecurity = {
    security: securityAccess.platformAdminOnly([
        PrincipalType.USER,
        PrincipalType.SERVICE,
    ]),
    // Belt-and-suspenders: even within the platform admin set,
    // these routes are super-admin only. The preHandler runs after
    // authn but before the route handler.
    preHandler: requireSuperAdmin,
}

const AdminListPlatformsRoute = {
    config: PlatformAdminSecurity,
    schema: {
        tags: ['license'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Operator: list per-platform license states (last 200 updated).',
    },
}

const AdminGetPlatformRoute = {
    config: PlatformAdminSecurity,
    schema: {
        tags: ['license'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Operator: read one platform\'s license state.',
        params: Type.Object({ platformId: Type.String({ minLength: 8 }) }),
    },
}

const AdminPlatformRevokeRoute = {
    config: PlatformAdminSecurity,
    schema: {
        tags: ['license'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Operator: mark a platform\'s license revoked. Engine treats revoked as Expired — writes refused, reads still allowed.',
        params: Type.Object({ platformId: Type.String({ minLength: 8 }) }),
    },
}

const AdminLagoBackfillRoute = {
    config: PlatformAdminSecurity,
    schema: {
        tags: ['license'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Super-admin: provision an existing platform into Lago (one-off backfill for platforms created before the provisioning hook landed).',
        params: Type.Object({ platformId: Type.String({ minLength: 8 }) }),
    },
}

const AdminBillingSyncRoute = {
    config: PlatformAdminSecurity,
    schema: {
        tags: ['license'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Super-admin: pull plan tier + cap + features for this platform from billing.thinkfleet.ai (Lago) and upsert into platform_license_state. The Lago customer external_id IS the platformId (MemMesh dedicated org). The engine picks up the new claims within 60s (its cache TTL).',
        params: Type.Object({ platformId: Type.String({ minLength: 8 }) }),
    },
}

const AdminPlatformRestoreRoute = {
    config: PlatformAdminSecurity,
    schema: {
        tags: ['license'],
        security: [SERVICE_KEY_SECURITY_OPENAPI],
        description: 'Operator: clear the revokedAt timestamp.',
        params: Type.Object({ platformId: Type.String({ minLength: 8 }) }),
    },
}

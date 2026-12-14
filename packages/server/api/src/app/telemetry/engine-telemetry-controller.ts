import { AppSystemProp, securityAccess } from '@activepieces/server-shared'
import { RateLimitOptions } from '@fastify/rate-limit'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'

import { system } from '../helper/system/system'

import {
    engineTelemetryService,
    isUuid,
    MAX_EVENTS_PER_BATCH,
} from './engine-telemetry-service'

/**
 * Anonymous engine telemetry ingest.
 *
 * ## Public by necessity
 *
 * The reporting install has no account — that is the entire point of the
 * "anonymous until activation" promise. So there is no principal to
 * authenticate, and the endpoint is rate-limited instead.
 *
 * What that buys an attacker is the ability to write junk rows, bounded by the
 * rate limit and by the service's closed-vocabulary validation, which turns
 * anything it does not recognise into `'unknown'` rather than storing it. What
 * it does not buy them is a way to read anything: there is no GET here.
 *
 * ## Ingest answers 204 even for a batch it discarded
 *
 * The device is fire-and-forget and cannot act on an error. A 4xx would only
 * produce retries from a client that has already moved on, so a malformed
 * batch is logged and dropped. This is the one place where swallowing an
 * error is the correct behaviour rather than a shortcut.
 *
 * ## Erasure is public too, and deliberately so
 *
 * A person exercising an erasure right may well have uninstalled the engine
 * and never had an account. Requiring them to authenticate in order to be
 * forgotten would be the wrong way round. The install id is a random UUID they
 * hold; possessing it is the authorisation, and it identifies nothing else.
 */
export const engineTelemetryController: FastifyPluginAsyncTypebox = async (app) => {
    app.post('/events', IngestRoute, async (req, reply) => {
        const accepted = await engineTelemetryService(req.log).ingest(req.body.events)
        if (accepted < req.body.events.length) {
            req.log.debug(
                { received: req.body.events.length, accepted },
                'engine telemetry: dropped events that failed validation',
            )
        }
        return reply.code(204).send()
    })

    // GDPR Art. 17, device half. The engine prints this exact call from
    // `thinkfleet-memory telemetry reset` so the user has the id in hand.
    app.post('/erase', EraseRoute, async (req, reply) => {
        if (!isUuid(req.body.installId)) {
            return reply.code(400).send({ message: 'installId must be a UUID' })
        }
        const deleted = await engineTelemetryService(req.log).eraseInstall(
            req.body.installId,
        )
        // Uniform response whether or not anything was held. Answering
        // differently would leak which install ids exist, and "we could not
        // find you" is not an acceptable reply to an erasure request.
        return { erased: true, events: deleted }
    })

    // GDPR Art. 15, device half. Returns everything held for this install id.
    app.post('/export', ExportRoute, async (req, reply) => {
        if (!isUuid(req.body.installId)) {
            return reply.code(400).send({ message: 'installId must be a UUID' })
        }
        const events = await engineTelemetryService(req.log).exportInstall(
            req.body.installId,
        )
        return { installId: req.body.installId, events, count: events.length }
    })
}

/** Telemetry is chatty by nature but each install reports a handful of events
 *  a day at most, so the sign-up limit is generous here rather than tight. */
const telemetryRateLimit: RateLimitOptions = {
    max: Number.parseInt(
        system.getOrThrow(AppSystemProp.API_RATE_LIMIT_AUTHN_MAX),
        10,
    ),
    timeWindow: system.getOrThrow(AppSystemProp.API_RATE_LIMIT_AUTHN_WINDOW),
}

/**
 * The wire schema, and the enforcement boundary for "metadata only".
 *
 * Every field is a number, an enum, or an identifier the device minted. There
 * is no free-form string, so there is no field a memory body, a query, a
 * secret name, a file path or a project name could arrive in. That mirrors
 * `memory_telemetry::event::Event` exactly, and the two are meant to be read
 * side by side.
 */
const EngineTelemetryEvent = Type.Object({
    schema_version: Type.Integer({ minimum: 1, maximum: 1000 }),
    install_id: Type.String({ minLength: 36, maxLength: 36 }),
    customer_id: Type.Optional(Type.String({ minLength: 1, maxLength: 64 })),
    name: Type.Union([
        Type.Literal('installed'),
        Type.Literal('tool_connected'),
        Type.Literal('activated'),
        Type.Literal('active_day'),
        Type.Literal('milestone_connected_one_tool'),
        Type.Literal('milestone_wrote_memories'),
        Type.Literal('milestone_active_day7'),
        Type.Literal('milestone_active_day28'),
        Type.Literal('milestone_connected_two_tools'),
    ]),
    occurred_at: Type.String({ minLength: 4, maxLength: 64 }),
    engine_version: Type.String({ minLength: 1, maxLength: 32 }),
    os: Type.String({ minLength: 1, maxLength: 32 }),
    arch: Type.String({ minLength: 1, maxLength: 32 }),
    tier: Type.Union([
        Type.Literal('free'),
        Type.Literal('pro'),
        Type.Literal('team'),
        Type.Literal('enterprise'),
        Type.Literal('unknown'),
    ]),
    tool_count: Type.Integer({ minimum: 0, maximum: 1000 }),
    tools: Type.Array(
        Type.Union([
            Type.Literal('claude-code'),
            Type.Literal('cursor'),
            Type.Literal('windsurf'),
            Type.Literal('codex'),
        ]),
        { maxItems: 32 },
    ),
    memory_count_bucket: Type.Union([
        Type.Literal('zero'),
        Type.Literal('1_10'),
        Type.Literal('11_100'),
        Type.Literal('101_500'),
        Type.Literal('501_5000'),
        Type.Literal('5000_plus'),
    ]),
    days_since_install: Type.Integer({ minimum: 0, maximum: 100000 }),
})

const IngestRoute = {
    config: {
        // No principal exists: the reporting install is anonymous by design.
        security: securityAccess.public(),
        rateLimit: telemetryRateLimit,
    },
    schema: {
        tags: ['telemetry'],
        description:
            'Anonymous engine usage metadata. Opt-in on the device. Every field is a number, an enum, or a device-minted id — there is no field that can carry memory content, queries, secret names, file paths or project names.',
        body: Type.Object({
            events: Type.Array(EngineTelemetryEvent, {
                minItems: 1,
                maxItems: MAX_EVENTS_PER_BATCH,
            }),
        }),
    },
}

const EraseRoute = {
    config: {
        security: securityAccess.public(),
        rateLimit: telemetryRateLimit,
    },
    schema: {
        tags: ['telemetry'],
        description:
            'GDPR erasure for an install id. Public: someone exercising an erasure right may have no account and may have already uninstalled. Possessing the install id is the authorisation.',
        body: Type.Object({
            installId: Type.String({ minLength: 36, maxLength: 36 }),
        }),
    },
}

const ExportRoute = {
    config: {
        security: securityAccess.public(),
        rateLimit: telemetryRateLimit,
    },
    schema: {
        tags: ['telemetry'],
        description:
            'GDPR subject access for an install id: everything this server holds for it.',
        body: Type.Object({
            installId: Type.String({ minLength: 36, maxLength: 36 }),
        }),
    },
}

import { AppSystemProp, exceptionHandler } from '@activepieces/server-shared'
import { apId, ApMultipartFile } from '@activepieces/shared'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import formBody from '@fastify/formbody'
import fastifyMultipart, { MultipartFile } from '@fastify/multipart'
import fastify, { FastifyInstance } from 'fastify'
import fastifyFavicon from 'fastify-favicon'
import { fastifyRawBody } from 'fastify-raw-body'
import qs from 'qs'
import { setupApp } from './app'
import { routeSecurityAudit } from './core/security/v2/authz/route-security-audit'
import { healthModule } from './health/health.module'
import { errorHandler } from './helper/error-handler'
import { system } from './helper/system/system'


export let app: FastifyInstance | undefined = undefined

export const setupServer = async (): Promise<FastifyInstance> => {
    app = await setupBaseApp()
    await setupApp(app)
    return app
}

async function setupBaseApp(): Promise<FastifyInstance> {
    const fileSizeLimit = system.getNumberOrThrow(AppSystemProp.MAX_FILE_SIZE_MB)
    const flowRunLogSizeLimit = system.getNumberOrThrow(AppSystemProp.MAX_FLOW_RUN_LOG_SIZE_MB)
    const app = fastify({
        disableRequestLogging: true,
        querystringParser: qs.parse,
        loggerInstance: system.globalLogger(),
        ignoreTrailingSlash: true,
        pluginTimeout: 30000,
        // Default 100MB, also set in nginx.conf
        bodyLimit: Math.max(fileSizeLimit + 4, flowRunLogSizeLimit + 4, 25) * 1024 * 1024,
        genReqId: () => {
            return `req_${apId()}`
        },
        ajv: {
            customOptions: {
                removeAdditional: 'all',
                useDefaults: true,
                // discriminator:true tells AJV to honor the OpenAPI-style
                // `discriminator` keyword on `oneOf` schemas — pick the
                // branch up-front via the named property, then validate
                // against just that branch. Without this, AJV walks every
                // branch in order and `removeAdditional` strips fields
                // that aren't on each branch as it goes, so by the time
                // the matching branch is tried the body is empty. Used by
                // the LandingBlock union (kind=hero|text|form|… 16 total).
                discriminator: true,
                keywords: ['errorMessage'],
                coerceTypes: 'array',
                formats: {},
            },
        },
    })

    // First, so every route (including plugin routes below) is audited for a
    // `config.security` declaration. Missing ones fail closed at request time.
    routeSecurityAudit.register(app)

    await app.register(fastifyFavicon)
    await app.register(fastifyMultipart, {
        attachFieldsToBody: 'keyValues',
        async onFile(part: MultipartFile) {
            const apFile: ApMultipartFile = {
                filename: part.filename,
                data: await part.toBuffer(),
                type: 'file',
                mimetype: part.mimetype,
            };
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (part as any).value = apFile
        },
    })
    exceptionHandler.initializeSentry(system.get(AppSystemProp.SENTRY_DSN))


    await app.register(fastifyRawBody, {
        field: 'rawBody',
        global: false,
        encoding: 'utf8',
        runFirst: true,
        routes: [],
    })

    await app.register(formBody, { parser: (str) => qs.parse(str) })
    app.setErrorHandler(errorHandler)
    const corsOrigin = system.get(AppSystemProp.CORS_ALLOWED_ORIGINS)
    if (!corsOrigin || corsOrigin === '*') {
        system.globalLogger().warn('AP_CORS_ALLOWED_ORIGINS is not set or is "*". Consider restricting this for production.')
    }
    await app.register(cors, {
        origin: !corsOrigin || corsOrigin === '*' ? true : corsOrigin.split(',').map((o) => o.trim()),
        exposedHeaders: ['*'],
        methods: ['*'],
    })
    await app.register(helmet, {
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                imgSrc: ["'self'", 'data:', 'https:'],
                connectSrc: ["'self'"],
                fontSrc: ["'self'", 'data:'],
            },
        },
        crossOriginEmbedderPolicy: false,
        // Allow window.opener for OAuth popup flows — without this,
        // helmet sets COOP: same-origin which severs the opener reference
        // after cross-origin redirects (Microsoft, Google, etc.)
        crossOriginOpenerPolicy: false,
    })
    // SurveyMonkey
    app.addContentTypeParser(
        'application/vnd.surveymonkey.response.v1+json',
        { parseAs: 'string' },
        app.getDefaultJsonParser('ignore', 'ignore'),
    )
    await app.register(healthModule)
    return app
}


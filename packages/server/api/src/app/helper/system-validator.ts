import { inspect } from 'util'
import { AppSystemProp, ContainerType, DatabaseType, RedisType, SystemProp, WorkerSystemProp } from '@activepieces/server-shared'
import { ApEdition, ApEnvironment, ExecutionMode, FileLocation, isNil, PieceSyncMode } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { s3Helper } from '../file/s3-helper'
import { encryptUtils } from './encryption'
import { jwtUtils } from './jwt-utils'
import { system } from './system/system'


function enumValidator<T extends string>(enumValues: T[]) {
    return (value: string) => {
        const isValid = enumValues.includes(value as T)
        return isValid ? true : `Value must be one of: ${enumValues.join(', ')}`
    }
}

function booleanValidator(value: string | undefined) {
    const isValid = value === 'true' || value === 'false'
    return isValid ? true : 'Value must be either "true" or "false"'
}

function numberValidator(value: string | undefined) {
    const isValid = !isNil(value) && !Number.isNaN(Number(value))
    return isValid ? true : 'Value must be a valid number'
}

function stringValidator(value: string) {
    const isValid = typeof value === 'string' && value.length > 0
    return isValid ? true : 'Value must be a non-empty string'
}

function urlValidator(value: string) {
    try {
        new URL(value)
        return true
    }
    catch {
        return 'Value must be a valid URL'
    }
}

const systemPropValidators: {
    [key in SystemProp]: (value: string) => true | string
} = {
    // AppSystemProp
    [AppSystemProp.EXECUTION_MODE]: enumValidator(Object.values(ExecutionMode)),
    [AppSystemProp.SKIP_PROJECT_LIMITS_CHECK]: booleanValidator,
    [AppSystemProp.LOG_LEVEL]: enumValidator(['error', 'warn', 'info', 'debug', 'trace']),
    [AppSystemProp.LOG_PRETTY]: booleanValidator,
    [AppSystemProp.ENVIRONMENT]: enumValidator(Object.values(ApEnvironment)),
    [AppSystemProp.TRIGGER_TIMEOUT_SECONDS]: numberValidator,
    [AppSystemProp.TRIGGER_HOOKS_TIMEOUT_SECONDS]: numberValidator,
    [AppSystemProp.FLOW_TIMEOUT_SECONDS]: numberValidator,
    [AppSystemProp.EVENT_DESTINATION_TIMEOUT_SECONDS]: numberValidator,
    [AppSystemProp.PAUSED_FLOW_TIMEOUT_DAYS]: numberValidator,
    [AppSystemProp.APP_WEBHOOK_SECRETS]: stringValidator,
    [AppSystemProp.MAX_FILE_SIZE_MB]: numberValidator,
    [AppSystemProp.MAX_FLOW_RUN_LOG_SIZE_MB]: numberValidator,
    [AppSystemProp.SANDBOX_MEMORY_LIMIT]: numberValidator,
    [AppSystemProp.SANDBOX_PROPAGATED_ENV_VARS]: stringValidator,
    [AppSystemProp.SENTRY_DSN]: urlValidator,
    [AppSystemProp.RUNS_METADATA_UPDATE_CONCURRENCY]: numberValidator,
    [AppSystemProp.LOKI_PASSWORD]: stringValidator,
    [AppSystemProp.LOKI_URL]: urlValidator,
    [AppSystemProp.LOKI_USERNAME]: stringValidator,

    [AppSystemProp.OIDC_CLIENT_ID]: stringValidator,
    [AppSystemProp.OIDC_CLIENT_SECRET]: stringValidator,
    [AppSystemProp.OIDC_ISSUER]: urlValidator,
    [AppSystemProp.OIDC_SCOPE]: stringValidator,
    [AppSystemProp.OTEL_ENABLED]: booleanValidator,
    [AppSystemProp.RAGFLOW_BASE_URL]: urlValidator,
    [AppSystemProp.RAGFLOW_API_KEY]: stringValidator,
    [AppSystemProp.HYPERDX_TOKEN]: stringValidator,
    [WorkerSystemProp.FRONTEND_URL]: urlValidator,
    [WorkerSystemProp.CONTAINER_TYPE]: enumValidator(Object.values(ContainerType)),
    [WorkerSystemProp.WORKER_TOKEN]: stringValidator,
    [WorkerSystemProp.PLATFORM_ID_FOR_DEDICATED_WORKER]: stringValidator,
    [WorkerSystemProp.PRE_WARM_CACHE]: booleanValidator,
    // AppSystemProp
    [AppSystemProp.API_KEY]: stringValidator,
    [AppSystemProp.TEMPLATES_API_KEY]: stringValidator,
    [AppSystemProp.TEMPLATE_MANAGER_API_KEY]: stringValidator,
    [AppSystemProp.API_RATE_LIMIT_AUTHN_ENABLED]: booleanValidator,
    [AppSystemProp.API_RATE_LIMIT_AUTHN_MAX]: numberValidator,
    [AppSystemProp.API_RATE_LIMIT_AUTHN_WINDOW]: stringValidator,
    [AppSystemProp.CLIENT_REAL_IP_HEADER]: stringValidator,
    [AppSystemProp.CLOUD_AUTH_ENABLED]: booleanValidator,
    [AppSystemProp.CONFIG_PATH]: stringValidator,
    [AppSystemProp.DB_TYPE]: enumValidator(Object.values(DatabaseType)),
    [AppSystemProp.DEV_PIECES]: stringValidator,
    [AppSystemProp.ENCRYPTION_KEY]: stringValidator,
    [AppSystemProp.EXECUTION_DATA_RETENTION_DAYS]: numberValidator,
    [AppSystemProp.JWT_SECRET]: stringValidator,
    [AppSystemProp.MAX_CONCURRENT_JOBS_PER_PROJECT]: numberValidator,
    [AppSystemProp.PIECES_CACHE_MAX_ENTRIES]: numberValidator,
    [AppSystemProp.PIECES_SYNC_MODE]: enumValidator(Object.values(PieceSyncMode)),
    [AppSystemProp.POSTGRES_DATABASE]: stringValidator,
    [AppSystemProp.POSTGRES_HOST]: stringValidator,
    [AppSystemProp.POSTGRES_PASSWORD]: stringValidator,
    [AppSystemProp.POSTGRES_PORT]: numberValidator,
    [AppSystemProp.POSTGRES_SSL_CA]: stringValidator,
    [AppSystemProp.POSTGRES_URL]: stringValidator,
    [AppSystemProp.POSTGRES_USERNAME]: stringValidator,
    [AppSystemProp.POSTGRES_USE_SSL]: booleanValidator,
    [AppSystemProp.POSTGRES_POOL_SIZE]: numberValidator,
    [AppSystemProp.POSTGRES_IDLE_TIMEOUT_MS]: numberValidator,
    [AppSystemProp.PROJECT_RATE_LIMITER_ENABLED]: booleanValidator,
    [AppSystemProp.QUEUE_UI_ENABLED]: booleanValidator,
    [AppSystemProp.QUEUE_UI_PASSWORD]: stringValidator,
    [AppSystemProp.QUEUE_UI_USERNAME]: stringValidator,
    [AppSystemProp.REDIS_TYPE]: enumValidator(Object.values(RedisType)),
    [AppSystemProp.REDIS_FAILED_JOB_RETENTION_DAYS]: numberValidator,
    [AppSystemProp.REDIS_FAILED_JOB_RETENTION_MAX_COUNT]: numberValidator,
    [AppSystemProp.REDIS_SSL_CA_FILE]: stringValidator,
    [AppSystemProp.REDIS_DB]: numberValidator,
    [AppSystemProp.REDIS_HOST]: stringValidator,
    [AppSystemProp.REDIS_PASSWORD]: stringValidator,
    [AppSystemProp.REDIS_PORT]: numberValidator,
    [AppSystemProp.REDIS_URL]: stringValidator,
    [AppSystemProp.REDIS_USER]: stringValidator,
    [AppSystemProp.REDIS_USE_SSL]: booleanValidator,
    [AppSystemProp.REDIS_SENTINEL_ROLE]: stringValidator,
    [AppSystemProp.REDIS_SENTINEL_HOSTS]: stringValidator,
    [AppSystemProp.REDIS_SENTINEL_NAME]: stringValidator,
    [AppSystemProp.S3_ACCESS_KEY_ID]: stringValidator,
    [AppSystemProp.S3_BUCKET]: stringValidator,
    [AppSystemProp.S3_ENDPOINT]: stringValidator,
    [AppSystemProp.S3_REGION]: stringValidator,
    [AppSystemProp.S3_SECRET_ACCESS_KEY]: stringValidator,
    [AppSystemProp.S3_USE_SIGNED_URLS]: booleanValidator,
    [AppSystemProp.S3_USE_IRSA]: booleanValidator,
    [AppSystemProp.VOICE_RECORDING_ENABLED]: booleanValidator,
    [AppSystemProp.SMTP_HOST]: stringValidator,
    [AppSystemProp.SMTP_PASSWORD]: stringValidator,
    [AppSystemProp.SMTP_PORT]: numberValidator,
    [AppSystemProp.SMTP_SENDER_EMAIL]: (value: string) => value.includes('@') ? true : 'Value must be a valid email address',
    [AppSystemProp.SMTP_SENDER_NAME]: stringValidator,
    [AppSystemProp.SMTP_USERNAME]: stringValidator,
    [AppSystemProp.TELEMETRY_ENABLED]: booleanValidator,
    [AppSystemProp.TRIGGER_DEFAULT_POLL_INTERVAL]: numberValidator,
    [AppSystemProp.WEBHOOK_TIMEOUT_SECONDS]: numberValidator,
    [AppSystemProp.LOAD_TRANSLATIONS_FOR_DEV_PIECES]: booleanValidator,
    [AppSystemProp.APPSUMO_TOKEN]: stringValidator,
    [AppSystemProp.FILE_STORAGE_LOCATION]: enumValidator(Object.values(FileLocation)),
    [AppSystemProp.FIREBASE_ADMIN_CREDENTIALS]: stringValidator,
    [AppSystemProp.FIREBASE_HASH_PARAMETERS]: stringValidator,
    [AppSystemProp.STRIPE_SECRET_KEY]: stringValidator,
    [AppSystemProp.STRIPE_WEBHOOK_SECRET]: stringValidator,
    [AppSystemProp.STRIPE_CONNECT_WEBHOOK_SECRET]: stringValidator,
    [AppSystemProp.FLOBYTE_ACTIVE_FLOWS_PRICE_ID]: stringValidator,
    [AppSystemProp.FLOBYTE_AI_CREDITS_PRICE_ID]: stringValidator,
    [AppSystemProp.FLOBYTE_WEB_SEARCHES_PRICE_ID]: stringValidator,
    [AppSystemProp.EXA_API_KEY]: stringValidator,
    [AppSystemProp.GOOGLE_PLACES_API_KEY]: stringValidator,
    [AppSystemProp.YELP_API_KEY]: stringValidator,
    [AppSystemProp.OPENCORPORATES_API_TOKEN]: stringValidator,
    [AppSystemProp.HUNTER_API_KEY]: stringValidator,
    [AppSystemProp.APOLLO_API_KEY]: stringValidator,
    [AppSystemProp.SNOV_API_KEY]: stringValidator,
    [AppSystemProp.SMTP_VERIFY_ENABLED]: booleanValidator,
    [AppSystemProp.HEYGEN_API_KEY]: stringValidator,
    [AppSystemProp.HIGGSFIELD_API_KEY]: stringValidator,
    [AppSystemProp.PEXELS_API_KEY]: stringValidator,
    [AppSystemProp.UNSPLASH_ACCESS_KEY]: stringValidator,
    [AppSystemProp.PIXABAY_API_KEY]: stringValidator,
    [AppSystemProp.ENVATO_PERSONAL_TOKEN]: stringValidator,
    [AppSystemProp.ADOBE_STOCK_API_KEY]: stringValidator,
    [AppSystemProp.MOTION_ARRAY_API_KEY]: stringValidator,
    [AppSystemProp.SHUTTERSTOCK_API_KEY]: stringValidator,
    [AppSystemProp.STORYBLOCKS_API_KEY]: stringValidator,
    [AppSystemProp.JAMENDO_CLIENT_ID]: stringValidator,
    [AppSystemProp.JAMENDO_CLIENT_SECRET]: stringValidator,
    [AppSystemProp.THINKFLEET_BROWSER_API_KEY]: stringValidator,
    [AppSystemProp.THINKFLEET_BROWSER_BASE_URL]: stringValidator,
    [AppSystemProp.APPLE_WALLET_PASS_TYPE_ID]: stringValidator,
    [AppSystemProp.APPLE_WALLET_TEAM_ID]: stringValidator,
    [AppSystemProp.APPLE_WALLET_SIGNING_CERT_PEM]: stringValidator,
    [AppSystemProp.APPLE_WALLET_SIGNING_KEY_PEM]: stringValidator,
    [AppSystemProp.APPLE_WALLET_SIGNING_KEY_PASSPHRASE]: stringValidator,
    [AppSystemProp.APPLE_WALLET_WWDR_PEM]: stringValidator,
    [AppSystemProp.GOOGLE_WALLET_ISSUER_ID]: stringValidator,
    [AppSystemProp.GOOGLE_WALLET_SERVICE_ACCOUNT_KEY]: stringValidator,
    [AppSystemProp.EMAIL_TRACKING_BASE_URL]: urlValidator,
    [AppSystemProp.RECEIPT_OCR_MODEL]: stringValidator,
    [AppSystemProp.RECEIPT_OCR_MIN_CONFIDENCE]: numberValidator,
    [AppSystemProp.SUPER_ADMIN_EMAIL]: stringValidator,
    [AppSystemProp.LAGO_ENABLED]: booleanValidator,
    [AppSystemProp.LAGO_API_URL]: stringValidator,
    [AppSystemProp.LAGO_API_KEY]: stringValidator,
    [AppSystemProp.LAGO_WEBHOOK_SECRET]: stringValidator,
    [AppSystemProp.PRODUCT_KEY]: stringValidator,
    [AppSystemProp.INTERNAL_URL]: stringValidator,
    [AppSystemProp.PM2_ENABLED]: booleanValidator,
    [AppSystemProp.EDITION]: enumValidator(Object.values(ApEdition)),
    [AppSystemProp.FEATUREBASE_API_KEY]: stringValidator,
    [AppSystemProp.OPENROUTER_PROVISION_KEY]: stringValidator,

    // AppSystemProp
    [WorkerSystemProp.WORKER_CONCURRENCY]: numberValidator,

    // Cloud
    [AppSystemProp.GOOGLE_CLIENT_ID]: stringValidator,
    [AppSystemProp.GOOGLE_CLIENT_SECRET]: stringValidator,

    // Cloudflare
    [AppSystemProp.CLOUDFLARE_API_TOKEN]: stringValidator,
    [AppSystemProp.CLOUDFLARE_API_BASE]: stringValidator,
    [AppSystemProp.CLOUDFLARE_ZONE_ID]: stringValidator,

    // Secret Manager
    [AppSystemProp.SECRET_MANAGER_API_KEY]: stringValidator,

    // Tables
    [AppSystemProp.MAX_RECORDS_PER_TABLE]: numberValidator,
    [AppSystemProp.MAX_FIELDS_PER_TABLE]: numberValidator,

    // MCP
    [AppSystemProp.ENABLE_FLOW_ON_PUBLISH]: booleanValidator,
    [AppSystemProp.LEAD_GEN_DASHBOARD_ENABLED]: booleanValidator,
    [AppSystemProp.ISSUE_ARCHIVE_DAYS]: (value: string) => {
        const days = parseInt(value)
        if (isNaN(days) || days < 0) {
            return 'Value must be a non-negative number'
        }
        return true
    },
    [AppSystemProp.CLOUD_OAUTH_URL]: () => true,
    [AppSystemProp.COMPOSIO_API_KEY]: () => true,
    [AppSystemProp.COMPOSIO_ENABLED]: booleanValidator,
    [AppSystemProp.BROWSERBASE_API_KEY]: () => true,
    [AppSystemProp.BROWSERBASE_PROJECT_ID]: () => true,
    [AppSystemProp.BROWSER_WORKER_QUEUE_NAME]: () => true,

    // LiteLLM
    [AppSystemProp.LITELLM_MASTER_KEY]: stringValidator,
    [AppSystemProp.LITELLM_BASE_URL]: stringValidator,

    // Billing
    [AppSystemProp.STRIPE_ENABLED]: booleanValidator,
    [AppSystemProp.LICENSE_KEY_SECRET]: stringValidator,

    // Telephony
    [AppSystemProp.TWILIO_MASTER_ACCOUNT_SID]: stringValidator,
    [AppSystemProp.TWILIO_MASTER_AUTH_TOKEN]: stringValidator,
    [AppSystemProp.TWILIO_PRIMARY_CUSTOMER_PROFILE_SID]: stringValidator,
    [AppSystemProp.TWILIO_RCS_MESSAGING_SERVICE_SID]: stringValidator,
    [AppSystemProp.TWILIO_WHATSAPP_FROM_NUMBER]: stringValidator,
    [AppSystemProp.FCM_PROJECT_ID]: stringValidator,
    [AppSystemProp.DEEPGRAM_API_KEY]: stringValidator,
    [AppSystemProp.FLOBYTE_SMS_CREDITS_PRICE_ID]: stringValidator,
    [AppSystemProp.FLOBYTE_VOICE_MINUTES_PRICE_ID]: stringValidator,
    [AppSystemProp.FLOBYTE_MEETING_MINUTES_PRICE_ID]: stringValidator,
    [AppSystemProp.ELEVENLABS_API_KEY]: stringValidator,
    [AppSystemProp.OPENAI_API_KEY]: stringValidator,
    [AppSystemProp.FLOBYTE_PHONE_NUMBERS_PRICE_ID]: stringValidator,
    [AppSystemProp.FLOBYTE_A2P_CAMPAIGN_MONTHLY_PRICE_ID]: stringValidator,
    [AppSystemProp.SKUFLOW_GROWTH_OS_MONTHLY_PRICE_ID]: stringValidator,
    [AppSystemProp.SKUFLOW_GROWTH_OS_YEARLY_PRICE_ID]: stringValidator,
    [AppSystemProp.SKUFLOW_PRINT_SHOP_MONTHLY_PRICE_ID]: stringValidator,
    [AppSystemProp.SKUFLOW_PRINT_SHOP_YEARLY_PRICE_ID]: stringValidator,
    [AppSystemProp.CORS_ALLOWED_ORIGINS]: stringValidator,
    [AppSystemProp.SESSION_COOKIE_DOMAIN]: stringValidator,
    [AppSystemProp.SESSION_COOKIE_NAME]: stringValidator,
    [AppSystemProp.SESSION_COOKIE_SECURE]: stringValidator,
    [AppSystemProp.SESSION_COOKIE_MAX_AGE_S]: stringValidator,
    [AppSystemProp.GITHUB_FEEDBACK_TOKEN]: stringValidator,
    [AppSystemProp.GITHUB_FEEDBACK_REPO]: stringValidator,
    [AppSystemProp.SEMANTIC_MODEL_ROUTER_ENABLED]: booleanValidator,
    [AppSystemProp.MAILGUN_API_KEY]: stringValidator,
    [AppSystemProp.MAILGUN_DOMAIN]: stringValidator,
    [AppSystemProp.MAILGUN_REGION]: stringValidator,
    [AppSystemProp.MAILGUN_SENDER_EMAIL]: stringValidator,
    [AppSystemProp.MAILGUN_SENDER_NAME]: stringValidator,
    [AppSystemProp.AUDIT_SIGNING_KEY]: stringValidator,
    [AppSystemProp.AUDIT_RETENTION_DAYS]: stringValidator,

    // Managed messaging platform (SES outbound + Route 53 white-label)
    [AppSystemProp.MESSAGING_AWS_REGION]: stringValidator,
    [AppSystemProp.SES_CONFIGURATION_SET]: stringValidator,
    [AppSystemProp.SES_SNS_TOPIC_ARN]: stringValidator,
    [AppSystemProp.SES_PLATFORM_SENDER_DOMAIN]: stringValidator,
    // The system sender — the address transactional mail (activation codes,
    // invitations, invoices) goes out as. Distinct from the per-platform
    // campaign sending above: one address for the product itself.
    [AppSystemProp.SES_REGION]: stringValidator,
    [AppSystemProp.SES_SENDER_EMAIL]: stringValidator,
    [AppSystemProp.SES_SENDER_NAME]: stringValidator,
    [AppSystemProp.ROUTE53_HOSTED_ZONE_ID]: stringValidator,
    [AppSystemProp.WHITE_LABEL_DNS_ROOT]: stringValidator,
    [AppSystemProp.TRACKING_DOMAIN]: stringValidator,
    [AppSystemProp.TRACKING_TOKEN_SIGNING_KEY]: stringValidator,

    // Remotion Lambda — Social Studio template renderer
    [AppSystemProp.REMOTION_AWS_REGION]: stringValidator,
    [AppSystemProp.REMOTION_LAMBDA_FUNCTION]: stringValidator,
    [AppSystemProp.REMOTION_LAMBDA_SERVE_URL]: stringValidator,
    [AppSystemProp.REMOTION_LAMBDA_OUTPUT_BUCKET]: stringValidator,
    [AppSystemProp.RENDER_WORKER_QUEUE_PREFIX]: () => true,
    [AppSystemProp.RENDER_WORKER_QUEUE_NAME]: () => true,
    // Lattice — operator-configurable event-type lists. Validated lazily
    // by latticeConfigService.parseEventTypeList (unrecognised values
    // get dropped, empty parse falls back to defaults). Accept anything
    // here; the service does the semantic check.
    [AppSystemProp.LATTICE_PURCHASE_EVENT_TYPES]: () => true,
    [AppSystemProp.LATTICE_ENGAGEMENT_EVENT_TYPES]: () => true,
    [AppSystemProp.LATTICE_SENT_EVENT_TYPES]: () => true,
}



const validateSystemPropTypes = () => {
    const systemProperties: SystemProp[] = [...Object.values(AppSystemProp), ...Object.values(AppSystemProp)]
    const errors: {
        [key in SystemProp]?: string
    } = {}

    for (const prop of systemProperties) {
        const value = system.get(prop)
        const onlyValidateIfValueIsSet = !isNil(value)
        if (onlyValidateIfValueIsSet) {
            const validationResult = systemPropValidators[prop](value)
            if (validationResult !== true) {
                errors[prop] = `Current value: ${value}. Expected: ${validationResult}`
            }
        }
    }
    return errors
}

export const validateEnvPropsOnStartup = async (log: FastifyBaseLogger): Promise<void> => {

    const environment = system.get(AppSystemProp.ENVIRONMENT)
    const fileStorageLocation = process.env.AP_FILE_STORAGE_LOCATION
    
    if (environment !== ApEnvironment.TESTING && fileStorageLocation === FileLocation.S3) {
        try {
            await s3Helper(log).validateS3Configuration()
        }
        catch (error: unknown) {
            throw new Error(JSON.stringify({
                error: inspect(error),
                message: 'S3 validation failed. Check your configuration and credentials.',
                docUrl: '',
            }))
        }
    }

    const errors = validateSystemPropTypes()
    if (Object.keys(errors).length > 0) {
        log.warn({
            errors,
        }, '[validateEnvPropsOnStartup]')
    }

    const codeSandboxType = process.env.AP_CODE_SANDBOX_TYPE
    if (!isNil(codeSandboxType)) {
        throw new Error(JSON.stringify({
            message: 'AP_CODE_SANDBOX_TYPE is deprecated, please use AP_EXECUTION_MODE instead',
            docUrl: '',
        }))
    }
    const encryptionKey = await encryptUtils.getEncryptionKey()
    const isValidHexKey = encryptionKey && /^[A-Za-z0-9]{32}$/.test(encryptionKey)
    if (!isValidHexKey) {
        throw new Error(JSON.stringify({
            message: 'AP_ENCRYPTION_KEY is missing or invalid. It must be a 32-character hexadecimal string (representing 16 bytes). You can generate one using the command: `openssl rand -hex 16`',
            docUrl: '',
        }))
    }
    const isApp = system.isApp()
    if (isApp) {
        const rentionPeriod = system.getNumberOrThrow(AppSystemProp.EXECUTION_DATA_RETENTION_DAYS)
        const maximumPausedFlowTimeout = system.getNumberOrThrow(AppSystemProp.PAUSED_FLOW_TIMEOUT_DAYS)
        if (maximumPausedFlowTimeout > rentionPeriod) {
            throw new Error(JSON.stringify({
                message: 'AP_PAUSED_FLOW_TIMEOUT_DAYS can not exceed AP_EXECUTION_DATA_RETENTION_DAYS',
            }))
        }
    }

    const jwtSecret = await jwtUtils.getJwtSecret()
    if (isNil(jwtSecret)) {
        throw new Error(JSON.stringify({
            message: 'AP_JWT_SECRET is undefined, please define it in the environment variables',
            docUrl: '',
        }))
    }

    const edition = system.getEdition()
    if ([ApEdition.CLOUD, ApEdition.ENTERPRISE].includes(edition) && environment === ApEnvironment.PRODUCTION) {
        const executionMode = system.getOrThrow<ExecutionMode>(AppSystemProp.EXECUTION_MODE)
        if (![ExecutionMode.SANDBOX_PROCESS, ExecutionMode.SANDBOX_CODE_ONLY, ExecutionMode.SANDBOX_CODE_AND_PROCESS].includes(executionMode)) {
            throw new Error(JSON.stringify({
                message: `Execution mode ${executionMode} is no longer supported in this edition, check the documentation for recent changes`,
                docUrl: '',
            }))
        }
    }

}

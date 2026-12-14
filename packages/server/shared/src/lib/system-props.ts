import path from 'path'
import { assertNotNullOrUndefined } from '@activepieces/shared'
import axios from 'axios'
import { environmentMigrations } from './env-migrations'

export const systemConstants = {
    ENGINE_EXECUTABLE_PATH: 'dist/packages/engine/main.js',
}

export type SystemProp = AppSystemProp | WorkerSystemProp

let cachedVersion: string | undefined

export enum AppSystemProp {
    API_KEY = 'API_KEY',
    TEMPLATES_API_KEY = 'TEMPLATES_API_KEY',
    TEMPLATE_MANAGER_API_KEY = 'TEMPLATE_MANAGER_API_KEY',
    API_RATE_LIMIT_AUTHN_ENABLED = 'API_RATE_LIMIT_AUTHN_ENABLED',
    API_RATE_LIMIT_AUTHN_MAX = 'API_RATE_LIMIT_AUTHN_MAX',
    API_RATE_LIMIT_AUTHN_WINDOW = 'API_RATE_LIMIT_AUTHN_WINDOW',
    APP_WEBHOOK_SECRETS = 'APP_WEBHOOK_SECRETS',
    APPSUMO_TOKEN = 'APPSUMO_TOKEN',
    CLIENT_REAL_IP_HEADER = 'CLIENT_REAL_IP_HEADER',
    CLOUD_AUTH_ENABLED = 'CLOUD_AUTH_ENABLED',
    CLOUD_OAUTH_URL = 'CLOUD_OAUTH_URL',
    BROWSERBASE_API_KEY = 'BROWSERBASE_API_KEY',
    BROWSERBASE_PROJECT_ID = 'BROWSERBASE_PROJECT_ID',
    BROWSER_WORKER_QUEUE_NAME = 'BROWSER_WORKER_QUEUE_NAME',
    COMPOSIO_API_KEY = 'COMPOSIO_API_KEY',
    COMPOSIO_ENABLED = 'COMPOSIO_ENABLED',
    CLOUDFLARE_API_BASE = 'CLOUDFLARE_API_BASE',
    CLOUDFLARE_API_TOKEN = 'CLOUDFLARE_API_TOKEN',
    CLOUDFLARE_ZONE_ID = 'CLOUDFLARE_ZONE_ID',
    CONFIG_PATH = 'CONFIG_PATH',
    DB_TYPE = 'DB_TYPE',
    DEV_PIECES = 'DEV_PIECES',
    EDITION = 'EDITION',
    ENABLE_FLOW_ON_PUBLISH = 'ENABLE_FLOW_ON_PUBLISH',
    LEAD_GEN_DASHBOARD_ENABLED = 'LEAD_GEN_DASHBOARD_ENABLED',
    ENCRYPTION_KEY = 'ENCRYPTION_KEY',
    ENVIRONMENT = 'ENVIRONMENT',
    EXECUTION_DATA_RETENTION_DAYS = 'EXECUTION_DATA_RETENTION_DAYS',
    EXECUTION_MODE = 'EXECUTION_MODE',
    FEATUREBASE_API_KEY = 'FEATUREBASE_API_KEY',
    FILE_STORAGE_LOCATION = 'FILE_STORAGE_LOCATION',
    FIREBASE_ADMIN_CREDENTIALS = 'FIREBASE_ADMIN_CREDENTIALS',
    FIREBASE_HASH_PARAMETERS = 'FIREBASE_HASH_PARAMETERS',
    FLOW_TIMEOUT_SECONDS = 'FLOW_TIMEOUT_SECONDS',
    GOOGLE_CLIENT_ID = 'GOOGLE_CLIENT_ID',
    GOOGLE_CLIENT_SECRET = 'GOOGLE_CLIENT_SECRET',
    HYPERDX_TOKEN = 'HYPERDX_TOKEN',
    INTERNAL_URL = 'INTERNAL_URL',
    ISSUE_ARCHIVE_DAYS = 'ISSUE_ARCHIVE_DAYS',
    JWT_SECRET = 'JWT_SECRET',
    LOAD_TRANSLATIONS_FOR_DEV_PIECES = 'LOAD_TRANSLATIONS_FOR_DEV_PIECES',
    LOG_LEVEL = 'LOG_LEVEL',
    LOG_PRETTY = 'LOG_PRETTY',
    LOKI_PASSWORD = 'LOKI_PASSWORD',
    LOKI_URL = 'LOKI_URL',
    LOKI_USERNAME = 'LOKI_USERNAME',
    MAX_CONCURRENT_JOBS_PER_PROJECT = 'MAX_CONCURRENT_JOBS_PER_PROJECT',
    MAX_FIELDS_PER_TABLE = 'MAX_FIELDS_PER_TABLE',
    MAX_FILE_SIZE_MB = 'MAX_FILE_SIZE_MB',
    MAX_FLOW_RUN_LOG_SIZE_MB = 'MAX_FLOW_RUN_LOG_SIZE_MB',
    MAX_RECORDS_PER_TABLE = 'MAX_RECORDS_PER_TABLE',
    OIDC_CLIENT_ID = 'OIDC_CLIENT_ID',
    OIDC_CLIENT_SECRET = 'OIDC_CLIENT_SECRET',
    OIDC_ISSUER = 'OIDC_ISSUER',
    OIDC_SCOPE = 'OIDC_SCOPE',
    OTEL_ENABLED = 'OTEL_ENABLED',
    RAGFLOW_BASE_URL = 'RAGFLOW_BASE_URL',
    RAGFLOW_API_KEY = 'RAGFLOW_API_KEY',
    PAUSED_FLOW_TIMEOUT_DAYS = 'PAUSED_FLOW_TIMEOUT_DAYS',
    PIECES_CACHE_MAX_ENTRIES = 'PIECES_CACHE_MAX_ENTRIES',
    PIECES_SYNC_MODE = 'PIECES_SYNC_MODE',
    PM2_ENABLED = 'PM2_ENABLED',
    POSTGRES_DATABASE = 'POSTGRES_DATABASE',
    POSTGRES_HOST = 'POSTGRES_HOST',
    POSTGRES_IDLE_TIMEOUT_MS = 'POSTGRES_IDLE_TIMEOUT_MS',
    POSTGRES_PASSWORD = 'POSTGRES_PASSWORD',
    POSTGRES_POOL_SIZE = 'POSTGRES_POOL_SIZE',
    POSTGRES_PORT = 'POSTGRES_PORT',
    POSTGRES_SSL_CA = 'POSTGRES_SSL_CA',
    POSTGRES_URL = 'POSTGRES_URL',
    POSTGRES_USERNAME = 'POSTGRES_USERNAME',
    POSTGRES_USE_SSL = 'POSTGRES_USE_SSL',
    PROJECT_RATE_LIMITER_ENABLED = 'PROJECT_RATE_LIMITER_ENABLED',
    QUEUE_UI_ENABLED = 'QUEUE_UI_ENABLED',
    QUEUE_UI_PASSWORD = 'QUEUE_UI_PASSWORD',
    QUEUE_UI_USERNAME = 'QUEUE_UI_USERNAME',
    REDIS_DB = 'REDIS_DB',
    REDIS_FAILED_JOB_RETENTION_DAYS = 'REDIS_FAILED_JOB_RETENTION_DAYS',
    REDIS_FAILED_JOB_RETENTION_MAX_COUNT = 'REDIS_FAILED_JOB_RETENTION_MAX_COUNT',
    REDIS_HOST = 'REDIS_HOST',
    REDIS_PASSWORD = 'REDIS_PASSWORD',
    REDIS_PORT = 'REDIS_PORT',
    REDIS_SENTINEL_HOSTS = 'REDIS_SENTINEL_HOSTS',
    REDIS_SENTINEL_NAME = 'REDIS_SENTINEL_NAME',
    REDIS_SENTINEL_ROLE = 'REDIS_SENTINEL_ROLE',
    REDIS_SSL_CA_FILE = 'REDIS_SSL_CA_FILE',
    REDIS_TYPE = 'REDIS_TYPE',
    REDIS_URL = 'REDIS_URL',
    REDIS_USER = 'REDIS_USER',
    REDIS_USE_SSL = 'REDIS_USE_SSL',
    RUNS_METADATA_UPDATE_CONCURRENCY = 'RUNS_METADATA_UPDATE_CONCURRENCY',
    S3_ACCESS_KEY_ID = 'S3_ACCESS_KEY_ID',
    S3_BUCKET = 'S3_BUCKET',
    S3_ENDPOINT = 'S3_ENDPOINT',
    S3_REGION = 'S3_REGION',
    S3_SECRET_ACCESS_KEY = 'S3_SECRET_ACCESS_KEY',
    S3_USE_IRSA = 'S3_USE_IRSA',
    S3_USE_SIGNED_URLS = 'S3_USE_SIGNED_URLS',
    VOICE_RECORDING_ENABLED = 'VOICE_RECORDING_ENABLED',
    SANDBOX_MEMORY_LIMIT = 'SANDBOX_MEMORY_LIMIT',
    SANDBOX_PROPAGATED_ENV_VARS = 'SANDBOX_PROPAGATED_ENV_VARS',
    SECRET_MANAGER_API_KEY = 'SECRET_MANAGER_API_KEY',
    SENTRY_DSN = 'SENTRY_DSN',
    SKIP_PROJECT_LIMITS_CHECK = 'SKIP_PROJECT_LIMITS_CHECK',
    SMTP_HOST = 'SMTP_HOST',
    SMTP_PASSWORD = 'SMTP_PASSWORD',
    SMTP_PORT = 'SMTP_PORT',
    SMTP_SENDER_EMAIL = 'SMTP_SENDER_EMAIL',
    SMTP_SENDER_NAME = 'SMTP_SENDER_NAME',
    SMTP_USERNAME = 'SMTP_USERNAME',
    STRIPE_ENABLED = 'STRIPE_ENABLED',
    STRIPE_SECRET_KEY = 'STRIPE_SECRET_KEY',
    STRIPE_WEBHOOK_SECRET = 'STRIPE_WEBHOOK_SECRET',
    // Stripe Connect (marketplace seller payouts, MR-14). Connect events are
    // signed with their own secret, distinct from the platform-account webhook.
    STRIPE_CONNECT_WEBHOOK_SECRET = 'STRIPE_CONNECT_WEBHOOK_SECRET',
    FLOBYTE_ACTIVE_FLOWS_PRICE_ID = 'FLOBYTE_ACTIVE_FLOWS_PRICE_ID',
    FLOBYTE_AI_CREDITS_PRICE_ID = 'FLOBYTE_AI_CREDITS_PRICE_ID',
    FLOBYTE_WEB_SEARCHES_PRICE_ID = 'FLOBYTE_WEB_SEARCHES_PRICE_ID',
    EXA_API_KEY = 'EXA_API_KEY',
    GOOGLE_PLACES_API_KEY = 'GOOGLE_PLACES_API_KEY',
    YELP_API_KEY = 'YELP_API_KEY',
    OPENCORPORATES_API_TOKEN = 'OPENCORPORATES_API_TOKEN',
    HUNTER_API_KEY = 'HUNTER_API_KEY',
    APOLLO_API_KEY = 'APOLLO_API_KEY',
    SNOV_API_KEY = 'SNOV_API_KEY',
    /** Feature flag for the SMTP-handshake email verifier. Default off
     *  because cloud providers (AWS, GCP, Heroku, Render, Railway) block
     *  outbound port 25. Operators on self-hosted infra with port 25 open
     *  can flip this on. */
    SMTP_VERIFY_ENABLED = 'SMTP_VERIFY_ENABLED',
    HEYGEN_API_KEY = 'HEYGEN_API_KEY',
    HIGGSFIELD_API_KEY = 'HIGGSFIELD_API_KEY',
    THINKFLEET_BROWSER_API_KEY = 'THINKFLEET_BROWSER_API_KEY',
    THINKFLEET_BROWSER_BASE_URL = 'THINKFLEET_BROWSER_BASE_URL',
    UNSPLASH_ACCESS_KEY = 'UNSPLASH_ACCESS_KEY',
    /**
     * Apple Wallet / PassKit signing credentials. Used by
     * walletPassService to sign .pkpass bundles. When unset, the wallet
     * endpoint returns 503 with a configuration message so operators
     * know what to provision. PEM strings stored inline (kubectl secret
     * mount preferred over env-var sprawl in prod).
     */
    APPLE_WALLET_PASS_TYPE_ID = 'APPLE_WALLET_PASS_TYPE_ID',
    APPLE_WALLET_TEAM_ID = 'APPLE_WALLET_TEAM_ID',
    APPLE_WALLET_SIGNING_CERT_PEM = 'APPLE_WALLET_SIGNING_CERT_PEM',
    APPLE_WALLET_SIGNING_KEY_PEM = 'APPLE_WALLET_SIGNING_KEY_PEM',
    APPLE_WALLET_SIGNING_KEY_PASSPHRASE = 'APPLE_WALLET_SIGNING_KEY_PASSPHRASE',
    APPLE_WALLET_WWDR_PEM = 'APPLE_WALLET_WWDR_PEM',
    /**
     * Google Wallet issuer + service account. JWT-signed save-link uses
     * GOOGLE_WALLET_SERVICE_ACCOUNT_KEY (JSON string of the service-account
     * private key) and GOOGLE_WALLET_ISSUER_ID to construct the pass class
     * + object payload. When unset, the wallet endpoint returns 503.
     */
    GOOGLE_WALLET_ISSUER_ID = 'GOOGLE_WALLET_ISSUER_ID',
    GOOGLE_WALLET_SERVICE_ACCOUNT_KEY = 'GOOGLE_WALLET_SERVICE_ACCOUNT_KEY',
    EMAIL_TRACKING_BASE_URL = 'EMAIL_TRACKING_BASE_URL',
    RECEIPT_OCR_MODEL = 'RECEIPT_OCR_MODEL',
    RECEIPT_OCR_MIN_CONFIDENCE = 'RECEIPT_OCR_MIN_CONFIDENCE',
    SUPER_ADMIN_EMAIL = 'SUPER_ADMIN_EMAIL',
    LAGO_ENABLED = 'LAGO_ENABLED',
    LAGO_API_URL = 'LAGO_API_URL',
    LAGO_API_KEY = 'LAGO_API_KEY',
    LAGO_WEBHOOK_SECRET = 'LAGO_WEBHOOK_SECRET',
    PRODUCT_KEY = 'PRODUCT_KEY',
    TELEMETRY_ENABLED = 'TELEMETRY_ENABLED',
    TRIGGER_DEFAULT_POLL_INTERVAL = 'TRIGGER_DEFAULT_POLL_INTERVAL',
    TRIGGER_HOOKS_TIMEOUT_SECONDS = 'TRIGGER_HOOKS_TIMEOUT_SECONDS',
    TRIGGER_TIMEOUT_SECONDS = 'TRIGGER_TIMEOUT_SECONDS',
    WEBHOOK_TIMEOUT_SECONDS = 'WEBHOOK_TIMEOUT_SECONDS',
    OPENROUTER_PROVISION_KEY = 'OPENROUTER_PROVISION_KEY',
    LITELLM_MASTER_KEY = 'LITELLM_MASTER_KEY',
    LICENSE_KEY_SECRET = 'LICENSE_KEY_SECRET',
    LITELLM_BASE_URL = 'LITELLM_BASE_URL',
    AUDIT_SIGNING_KEY = 'AUDIT_SIGNING_KEY',
    AUDIT_RETENTION_DAYS = 'AUDIT_RETENTION_DAYS',
    SEMANTIC_MODEL_ROUTER_ENABLED = 'SEMANTIC_MODEL_ROUTER_ENABLED',
    EVENT_DESTINATION_TIMEOUT_SECONDS = 'EVENT_DESTINATION_TIMEOUT_SECONDS',
    TWILIO_MASTER_ACCOUNT_SID = 'TWILIO_MASTER_ACCOUNT_SID',
    TWILIO_MASTER_AUTH_TOKEN = 'TWILIO_MASTER_AUTH_TOKEN',
    /** SID of the operator's approved Primary Customer Profile on the
     *  master Twilio account. Required for the ISV model — every
     *  per-tenant Secondary Customer Profile must attach this Primary
     *  as an EntityAssignment, or Twilio's review rejects with
     *  "Primary customer profile bundle is null". Operator creates the
     *  Primary once via the Twilio console, waits for trust-team
     *  approval (1-3 days), then sets this SID. Find it at
     *  https://console.twilio.com/us1/develop/trust-hub/customer-profiles/business. */
    TWILIO_PRIMARY_CUSTOMER_PROFILE_SID = 'TWILIO_PRIMARY_CUSTOMER_PROFILE_SID',
    /** Twilio Messaging Service SID with an attached RCS sender pool.
     *  When set, RCS sends use this; otherwise RCS attempts use the
     *  project's outbound SMS number with `MessagingServiceSid` empty,
     *  which Twilio downgrades to plain SMS. */
    TWILIO_RCS_MESSAGING_SERVICE_SID = 'TWILIO_RCS_MESSAGING_SERVICE_SID',
    /** WhatsApp-enabled From number provisioned in Twilio. Required for
     *  WhatsApp sends. Stored without the `whatsapp:` prefix; the sender
     *  prepends it. */
    TWILIO_WHATSAPP_FROM_NUMBER = 'TWILIO_WHATSAPP_FROM_NUMBER',
    /** FCM project id (read from the FIREBASE_ADMIN_CREDENTIALS JSON when
     *  unset). The push sender hits FCM's HTTP v1 endpoint at
     *  https://fcm.googleapis.com/v1/projects/{project_id}/messages:send. */
    FCM_PROJECT_ID = 'FCM_PROJECT_ID',
    DEEPGRAM_API_KEY = 'DEEPGRAM_API_KEY',
    ELEVENLABS_API_KEY = 'ELEVENLABS_API_KEY',
    OPENAI_API_KEY = 'OPENAI_API_KEY',
    FLOBYTE_SMS_CREDITS_PRICE_ID = 'FLOBYTE_SMS_CREDITS_PRICE_ID',
    FLOBYTE_VOICE_MINUTES_PRICE_ID = 'FLOBYTE_VOICE_MINUTES_PRICE_ID',
    FLOBYTE_PHONE_NUMBERS_PRICE_ID = 'FLOBYTE_PHONE_NUMBERS_PRICE_ID',
    FLOBYTE_MEETING_MINUTES_PRICE_ID = 'FLOBYTE_MEETING_MINUTES_PRICE_ID',
    FLOBYTE_A2P_CAMPAIGN_MONTHLY_PRICE_ID = 'FLOBYTE_A2P_CAMPAIGN_MONTHLY_PRICE_ID',
    SKUFLOW_GROWTH_OS_MONTHLY_PRICE_ID = 'SKUFLOW_GROWTH_OS_MONTHLY_PRICE_ID',
    SKUFLOW_GROWTH_OS_YEARLY_PRICE_ID = 'SKUFLOW_GROWTH_OS_YEARLY_PRICE_ID',
    SKUFLOW_PRINT_SHOP_MONTHLY_PRICE_ID = 'SKUFLOW_PRINT_SHOP_MONTHLY_PRICE_ID',
    SKUFLOW_PRINT_SHOP_YEARLY_PRICE_ID = 'SKUFLOW_PRINT_SHOP_YEARLY_PRICE_ID',
    CORS_ALLOWED_ORIGINS = 'CORS_ALLOWED_ORIGINS',
    SESSION_COOKIE_DOMAIN = 'SESSION_COOKIE_DOMAIN',
    SESSION_COOKIE_NAME = 'SESSION_COOKIE_NAME',
    SESSION_COOKIE_SECURE = 'SESSION_COOKIE_SECURE',
    SESSION_COOKIE_MAX_AGE_S = 'SESSION_COOKIE_MAX_AGE_S',
    GITHUB_FEEDBACK_TOKEN = 'GITHUB_FEEDBACK_TOKEN',
    GITHUB_FEEDBACK_REPO = 'GITHUB_FEEDBACK_REPO',
    // Amazon SES. Credentials are deliberately absent: the SDK's default
    // provider chain resolves the task role, so on EKS with IRSA an
    // ses:SendEmail policy is the whole configuration — the same posture
    // S3_USE_IRSA already establishes. Only the verified sender is required;
    // region falls back to the ambient AWS_REGION the pod carries.
    // SES_CONFIGURATION_SET is already declared below and reused as-is.
    SES_REGION = 'SES_REGION',
    SES_SENDER_EMAIL = 'SES_SENDER_EMAIL',
    SES_SENDER_NAME = 'SES_SENDER_NAME',
    MAILGUN_API_KEY = 'MAILGUN_API_KEY',
    MAILGUN_DOMAIN = 'MAILGUN_DOMAIN',
    MAILGUN_REGION = 'MAILGUN_REGION',
    MAILGUN_SENDER_EMAIL = 'MAILGUN_SENDER_EMAIL',
    MAILGUN_SENDER_NAME = 'MAILGUN_SENDER_NAME',
    // ─── Managed messaging platform (SES outbound + Route 53 white-label) ───
    /** AWS region for SES + SNS + Route 53 SDK clients. Default us-east-1
     *  to match where the SES identities + SNS topics live. */
    MESSAGING_AWS_REGION = 'MESSAGING_AWS_REGION',
    /** SES configuration set used for outbound campaign/transactional sends.
     *  Wires the event destination that publishes delivery/bounce/complaint
     *  events to the SNS topic. `internal-app-production` in prod,
     *  `internal-app-qa` in QA. */
    SES_CONFIGURATION_SET = 'SES_CONFIGURATION_SET',
    /** SNS topic ARN that receives SES delivery/bounce/complaint events.
     *  Used by the SNS subscription confirmation flow + to verify event
     *  payload origin. */
    SES_SNS_TOPIC_ARN = 'SES_SNS_TOPIC_ARN',
    /** Platform-level sending identity for system transactional emails
     *  ("welcome to the platform", admin notifications). Different from per-
     *  tenant sending domains which the tenant verifies separately. */
    SES_PLATFORM_SENDER_DOMAIN = 'SES_PLATFORM_SENDER_DOMAIN',
    /** Route 53 hosted zone id for the parent zone we provision per-tenant
     *  CNAMEs into. Single zone for both envs — env separation is by
     *  subdomain prefix (see WHITE_LABEL_DNS_ROOT). */
    ROUTE53_HOSTED_ZONE_ID = 'ROUTE53_HOSTED_ZONE_ID',
    /** Subdomain under which per-tenant DKIM CNAMEs are provisioned —
     *  `growth.thinkfleet.ai` in prod, `qa-growth.thinkfleet.ai` in QA.
     *  Tenant DNS records reference only this subdomain, never the
     *  underlying SES (`*.dkim.amazonses.com`) hostnames. */
    WHITE_LABEL_DNS_ROOT = 'WHITE_LABEL_DNS_ROOT',
    /** Public hostname that serves the tracking pixel + click-redirect
     *  endpoints. `track.growth.thinkfleet.ai` in prod, `track.qa-growth
     *  .thinkfleet.ai` in QA. Same K8s ingress as the main api. */
    TRACKING_DOMAIN = 'TRACKING_DOMAIN',
    /** HMAC signing secret for tracking-link + tracking-pixel tokens.
     *  Shared with the unsubscribe-token signer. Rotated separately from
     *  application JWT keys. */
    TRACKING_TOKEN_SIGNING_KEY = 'TRACKING_TOKEN_SIGNING_KEY',
    /** Remotion Lambda — region the function + site bucket live in. */
    REMOTION_AWS_REGION = 'REMOTION_AWS_REGION',
    /** Output of `remotion lambda functions deploy`. Stored in env so the
     *  api pod doesn't have to discover it on each enqueue. */
    REMOTION_LAMBDA_FUNCTION = 'REMOTION_LAMBDA_FUNCTION',
    /** Output of `remotion lambda sites create`. URL of the deployed
     *  composition bundle that Lambda renders against. */
    REMOTION_LAMBDA_SERVE_URL = 'REMOTION_LAMBDA_SERVE_URL',
    /** Render output bucket — Remotion auto-creates this on first deploy
     *  as `remotionlambda-<region>-<hash>`. */
    REMOTION_LAMBDA_OUTPUT_BUCKET = 'REMOTION_LAMBDA_OUTPUT_BUCKET',
    /** Pexels API key — backs the Social Studio editor's stock tab.
     *  Free tier (200/hour, 20k/month) handles SMB usage easily.
     *  Optional: when missing, the Stock tab shows a "configure
     *  Pexels" empty state instead of search results. */
    PEXELS_API_KEY = 'PEXELS_API_KEY',
    /** Pixabay API key for the cross-provider stock-asset search.
     *  Free tier — generous (100 req/min, 5000/hour) and no rate-limit
     *  storms. Get one at https://pixabay.com/api/docs/ (signup required).
     *  Optional: when missing, Pixabay is silently skipped in fan-out
     *  rather than throwing — operators with only Pexels + Unsplash
     *  configured see no change. */
    PIXABAY_API_KEY = 'PIXABAY_API_KEY',
    /** Envato Personal Token (Phase 2 stub). Operators provide this so
     *  we can record their Envato Elements subscription against the
     *  project; no public search API exists for Elements today. */
    ENVATO_PERSONAL_TOKEN = 'ENVATO_PERSONAL_TOKEN',
    /** Adobe Stock partner API key (Phase 2 stub). Service-account
     *  rotation (JWT signing for production search) is queued behind
     *  this PR. */
    ADOBE_STOCK_API_KEY = 'ADOBE_STOCK_API_KEY',
    /** Motion Array partner API key (Phase 2 stub). Real key requires
     *  business-development outreach. */
    MOTION_ARRAY_API_KEY = 'MOTION_ARRAY_API_KEY',
    /** Shutterstock OAuth2 client_id (Phase 3 stub). Real adapter
     *  also needs client_secret + token-exchange flow. */
    SHUTTERSTOCK_API_KEY = 'SHUTTERSTOCK_API_KEY',
    /** Storyblocks public key (Phase 3 stub). Real adapter also needs
     *  the private key for HMAC request signing. */
    STORYBLOCKS_API_KEY = 'STORYBLOCKS_API_KEY',
    /** Jamendo client_id for the editor's stock music search. Public
     *  read-only API — no client_secret required for /tracks queries.
     *  Optional: when missing, the Audio section shows a "configure
     *  Jamendo" empty state instead of music tiles. */
    JAMENDO_CLIENT_ID = 'JAMENDO_CLIENT_ID',
    /** Optional Jamendo client_secret. Stored for future OAuth flows
     *  (operator playlists, favorites). Public read-only search uses
     *  client_id only. */
    JAMENDO_CLIENT_SECRET = 'JAMENDO_CLIENT_SECRET',
    /** BullMQ key prefix for the social-video-render queue. Required so
     *  shared Redis (qa + prod on same instance) doesn't cross-pollinate
     *  jobs. Producer + worker must agree. e.g. `gos:qa`. */
    RENDER_WORKER_QUEUE_PREFIX = 'RENDER_WORKER_QUEUE_PREFIX',
    /** Override for the social-video-render queue name. Defaults to
     *  `social-video-render`; mostly here for parity with browser-worker. */
    RENDER_WORKER_QUEUE_NAME = 'RENDER_WORKER_QUEUE_NAME',
    /** Comma-separated ContactEventType values that the Lattice extractor
     *  treats as "purchase-like" (drives recurring/day/time/product/bundle
     *  algorithms). Defaults to `purchase`. Operators with custom event
     *  taxonomies (e.g. SaaS using FEATURE_USED, B2B using DEAL_CLOSED)
     *  override here. */
    LATTICE_PURCHASE_EVENT_TYPES = 'LATTICE_PURCHASE_EVENT_TYPES',
    /** Comma-separated ContactEventType values treated as engagement
     *  signals for the send-time-preference algorithm. Defaults to
     *  `campaign_redeemed,interaction`. */
    LATTICE_ENGAGEMENT_EVENT_TYPES = 'LATTICE_ENGAGEMENT_EVENT_TYPES',
    /** Comma-separated ContactEventType values treated as outbound sends
     *  for the channel-preference algorithm. Defaults to
     *  `campaign_sent`. */
    LATTICE_SENT_EVENT_TYPES = 'LATTICE_SENT_EVENT_TYPES',
}

export enum ContainerType {
    WORKER = 'WORKER',
    APP = 'APP',
    WORKER_AND_APP = 'WORKER_AND_APP',
    /** Lightweight process that only runs BullMQ system job consumers (scheduled tasks, dashboard prefetch, etc.) — no HTTP server, no flow workers */
    SYSTEM_WORKER = 'SYSTEM_WORKER',
}

export enum WorkerSystemProp {
    WORKER_TOKEN = 'WORKER_TOKEN',
    CONTAINER_TYPE = 'CONTAINER_TYPE',
    FRONTEND_URL = 'FRONTEND_URL',

    // Optional
    WORKER_CONCURRENCY = 'WORKER_CONCURRENCY',
    PLATFORM_ID_FOR_DEDICATED_WORKER = 'PLATFORM_ID_FOR_DEDICATED_WORKER',
    PRE_WARM_CACHE = 'PRE_WARM_CACHE',
}


export const environmentVariables = {
    hasAppModules(): boolean {
        const environment = this.getEnvironment(WorkerSystemProp.CONTAINER_TYPE) ?? ContainerType.WORKER_AND_APP
        return [ContainerType.APP, ContainerType.WORKER_AND_APP].includes(environment as ContainerType)
    },
    getNumberEnvironment: (prop: WorkerSystemProp | AppSystemProp): number | undefined => {
        const value = environmentVariables.getEnvironment(prop)
        return value ? parseInt(value) : undefined
    },
    getBooleanEnvironment: (prop: WorkerSystemProp | AppSystemProp): boolean | undefined => {
        const value = environmentVariables.getEnvironment(prop)
        return value ? value === 'true' : undefined
    },
    getEnvironment: (prop: WorkerSystemProp | AppSystemProp): string | undefined => {
        const environmnetVariables = environmentMigrations.migrate()
        return environmnetVariables['AP_' + prop]
    },
    getEnvironmentOrThrow: (prop: WorkerSystemProp | AppSystemProp): string => {
        const value = environmentVariables.getEnvironment(prop)
        assertNotNullOrUndefined(value, `Environment variable ${prop} is not set`)
        return value
    },
}

export const apVersionUtil = {
    async getCurrentRelease(): Promise<string> {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const packageJson = require(path.resolve(process.cwd(), 'package.json'))
        return packageJson.version
    },
    async getLatestRelease(): Promise<string> {
        try {
            if (cachedVersion) {
                return cachedVersion
            }
            const response = await axios.get<PackageJson>(
                'https://raw.githubusercontent.com/activepieces/activepieces/main/package.json',
                {
                    timeout: 5000,
                },
            )
            cachedVersion = response.data.version
            return response.data.version
        }
        catch (ex) {
            return '0.0.0'
        }
    },
}

type PackageJson = {
    version: string
}

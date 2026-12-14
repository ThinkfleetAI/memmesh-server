import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Customer webhooks — push-based event delivery to external systems.
 *
 * Two tables:
 *   - customer_webhook: subscription config (url, signing secret, events,
 *     redact list, enabled flag, failure counter)
 *   - customer_webhook_delivery: audit row per attempt for replay +
 *     debugging. We keep ~30 days then GC (not in this migration).
 *
 * The signing secret is the HMAC key used by both sides — we store it
 * in plaintext because the server must hold it to sign outbound payloads,
 * and the operator's receiver must hold the same value to verify them.
 * The UI shows the value once at create / rotate; subsequent reads only
 * expose `secretLast4` for display.
 */
export class AddCustomerWebhook2690000000000 implements MigrationInterface {
    name = 'AddCustomerWebhook2690000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "customer_webhook" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(255) NOT NULL,
                "url" text NOT NULL,
                "events" jsonb NOT NULL DEFAULT '[]'::jsonb,
                "secret" varchar(128) NOT NULL,
                "secretLast4" varchar(8) NOT NULL,
                "enabled" boolean NOT NULL DEFAULT true,
                "redactFields" jsonb,
                "createdByUserId" varchar(21),
                "lastDeliveryAt" TIMESTAMP WITH TIME ZONE,
                "lastDeliveryStatus" integer,
                "consecutiveFailures" integer NOT NULL DEFAULT 0,
                CONSTRAINT "pk_customer_webhook" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_customer_webhook_project" ON "customer_webhook" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_customer_webhook_enabled" ON "customer_webhook" ("projectId", "enabled")`)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "customer_webhook_delivery" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "webhookId" varchar(21) NOT NULL,
                "eventType" varchar(64) NOT NULL,
                "payload" jsonb NOT NULL,
                "responseStatus" integer,
                "responseBody" text,
                "attempt" integer NOT NULL DEFAULT 1,
                "deliveredAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "durationMs" integer,
                "errorMessage" text,
                CONSTRAINT "pk_customer_webhook_delivery" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_customer_webhook_delivery_webhook" ON "customer_webhook_delivery" ("webhookId", "deliveredAt")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "customer_webhook_delivery"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "customer_webhook"`)
    }
}

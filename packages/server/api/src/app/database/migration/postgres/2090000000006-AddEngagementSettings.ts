import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Project-level engagement orchestration settings: default promo provider
 * flow, default delivery flow, optional vendor-register flow, and per-hook
 * timeouts/fail-open flags.
 *
 * One row per project, upserted at first read so the UI never sees a 404
 * for a fresh project.
 */
export class AddEngagementSettings2090000000006 implements MigrationInterface {
    name = 'AddEngagementSettings2090000000006'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_engagement_settings" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "defaultPromoProviderFlowId" character varying(21),
                "defaultPromoProviderFlowVersionId" character varying(21),
                "promoProviderTimeoutMs" integer NOT NULL DEFAULT 30000,
                "defaultDeliveryFlowId" character varying(21),
                "defaultDeliveryFlowVersionId" character varying(21),
                "deliveryTimeoutMs" integer NOT NULL DEFAULT 30000,
                "defaultVendorRegisterFlowId" character varying(21),
                "defaultVendorRegisterFlowVersionId" character varying(21),
                "failOpenOnPromoError" boolean NOT NULL DEFAULT true,
                "failOpenOnDeliveryError" boolean NOT NULL DEFAULT false,
                CONSTRAINT "PK_clawdbot_engagement_settings" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_engagement_settings_project"
            ON "clawdbot_engagement_settings" ("projectId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_engagement_settings_project"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_engagement_settings"`)
    }
}

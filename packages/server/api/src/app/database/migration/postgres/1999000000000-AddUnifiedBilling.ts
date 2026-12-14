import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddUnifiedBilling1999000000000 implements MigrationInterface {
    name = 'AddUnifiedBilling1999000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // 1. Create usage_record table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "usage_record" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21),
                "chatbotId" varchar(21),
                "positionId" varchar(21),
                "conversationId" varchar(21),
                "category" varchar(32) NOT NULL,
                "subcategory" varchar(128) NOT NULL,
                "units" real NOT NULL DEFAULT 0,
                "unitType" varchar(32) NOT NULL,
                "costCents" integer NOT NULL DEFAULT 0,
                "providerCostCents" integer,
                "provider" varchar(64) NOT NULL,
                "metadata" jsonb,
                CONSTRAINT "pk_usage_record" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_usage_record_platform_created" ON "usage_record" ("platformId", "created")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_usage_record_chatbot_created" ON "usage_record" ("chatbotId", "created")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_usage_record_project_category" ON "usage_record" ("projectId", "category", "created")`)

        // 2. Create usage_rate table
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "usage_rate" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "category" varchar(32) NOT NULL,
                "subcategory" varchar(128) NOT NULL,
                "unitType" varchar(32) NOT NULL,
                "rateCentsPerUnit" real NOT NULL,
                "displayName" varchar NOT NULL,
                "description" text,
                "isActive" boolean NOT NULL DEFAULT true,
                CONSTRAINT "pk_usage_rate" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "idx_usage_rate_category_subcategory" ON "usage_rate" ("category", "subcategory")`)

        // 3. Add unified billing columns to flobyte_platform_plan
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "includedUsageCents" integer NOT NULL DEFAULT 500`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "monthlySpendingCapCents" integer`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "usageAutoRechargeEnabled" boolean NOT NULL DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "usageAutoRechargeAmountCents" integer NOT NULL DEFAULT 5000`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "usageAutoRechargeMaxPerMonth" integer NOT NULL DEFAULT 3`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "usageAutoRechargesThisPeriod" integer NOT NULL DEFAULT 0`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "usageTotalSpentCents" integer NOT NULL DEFAULT 0`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "usageBonusCents" integer NOT NULL DEFAULT 0`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "usagePeriodStart" TIMESTAMP WITH TIME ZONE`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "usageAlertThresholds" jsonb NOT NULL DEFAULT '[50, 80, 90, 100]'`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "usageLastAlertThreshold" integer`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "commitmentTier" varchar`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" ADD COLUMN IF NOT EXISTS "commitmentDiscountPercent" integer NOT NULL DEFAULT 0`)

        // 4. Seed default usage rates
        await queryRunner.query(`
            INSERT INTO "usage_rate" ("id", "category", "subcategory", "unitType", "rateCentsPerUnit", "displayName", "description")
            VALUES
                ('ur_sonnet_in', 'ai_inference', 'claude-sonnet:input', 'tokens', 0.0003, 'Claude Sonnet Input', 'Per 1M tokens: $3.00'),
                ('ur_sonnet_out', 'ai_inference', 'claude-sonnet:output', 'tokens', 0.0015, 'Claude Sonnet Output', 'Per 1M tokens: $15.00'),
                ('ur_opus_in', 'ai_inference', 'claude-opus:input', 'tokens', 0.0015, 'Claude Opus Input', 'Per 1M tokens: $15.00'),
                ('ur_opus_out', 'ai_inference', 'claude-opus:output', 'tokens', 0.0075, 'Claude Opus Output', 'Per 1M tokens: $75.00'),
                ('ur_haiku_in', 'ai_inference', 'claude-haiku:input', 'tokens', 0.00008, 'Claude Haiku Input', 'Per 1M tokens: $0.80'),
                ('ur_haiku_out', 'ai_inference', 'claude-haiku:output', 'tokens', 0.0004, 'Claude Haiku Output', 'Per 1M tokens: $4.00'),
                ('ur_gpt4o_in', 'ai_inference', 'gpt-4o:input', 'tokens', 0.00025, 'GPT-4o Input', 'Per 1M tokens: $2.50'),
                ('ur_gpt4o_out', 'ai_inference', 'gpt-4o:output', 'tokens', 0.001, 'GPT-4o Output', 'Per 1M tokens: $10.00'),
                ('ur_gpt4om_in', 'ai_inference', 'gpt-4o-mini:input', 'tokens', 0.000015, 'GPT-4o Mini Input', 'Per 1M tokens: $0.15'),
                ('ur_gpt4om_out', 'ai_inference', 'gpt-4o-mini:output', 'tokens', 0.00006, 'GPT-4o Mini Output', 'Per 1M tokens: $0.60'),
                ('ur_search', 'web_search', 'instant', 'calls', 0.7, 'Web Search', 'Per search: $0.007'),
                ('ur_deep_search', 'web_search', 'deep', 'calls', 5.0, 'Deep Research', 'Per deep research: $0.05'),
                ('ur_page_fetch', 'web_search', 'page_content', 'pages', 0.1, 'Page Fetch', 'Per page: $0.001'),
                ('ur_browser', 'browser', 'autonomous_step', 'steps', 1.0, 'Browser Step', 'Per autonomous step: $0.01'),
                ('ur_sms', 'communication', 'sms_outbound', 'segments', 0.8, 'SMS Outbound', 'Per SMS: $0.008'),
                ('ur_voice', 'communication', 'voice', 'minutes', 1.3, 'Voice Call', 'Per minute: $0.013'),
                ('ur_sandbox', 'sandbox', 'compute', 'hours', 10.0, 'Sandbox Compute', 'Per hour: $0.10')
            ON CONFLICT DO NOTHING
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "usage_record"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "usage_rate"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "includedUsageCents"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "monthlySpendingCapCents"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "usageAutoRechargeEnabled"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "usageAutoRechargeAmountCents"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "usageAutoRechargeMaxPerMonth"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "usageAutoRechargesThisPeriod"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "usageTotalSpentCents"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "usageBonusCents"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "usagePeriodStart"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "usageAlertThresholds"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "usageLastAlertThreshold"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "commitmentTier"`)
        await queryRunner.query(`ALTER TABLE "flobyte_platform_plan" DROP COLUMN IF EXISTS "commitmentDiscountPercent"`)
    }
}

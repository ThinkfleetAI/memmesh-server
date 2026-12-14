import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Commerce project settings — per-project defaults that apply across
 * the operator's products / quotes / orders.
 *
 * v1 holds default markup percentages so the operator doesn't have to
 * retype them on every product. The table is keyed by projectId
 * (unique) and lazy-created on first read by the service layer, so
 * existing projects don't need a backfill — they get a settings row
 * with null defaults the first time the UI fetches them.
 *
 * Percentages use numeric(7,2) to match the per-product markup
 * columns landed in 3020.
 */
export class AddCommerceProjectSettings3030000000000 implements MigrationInterface {
    name = 'AddCommerceProjectSettings3030000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "commerce_project_settings" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "defaultMarkupPct" numeric(7,2),
                "defaultCustomizationMarkupPct" numeric(7,2),
                CONSTRAINT "pk_commerce_project_settings" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_commerce_project_settings_project"
            ON "commerce_project_settings" ("projectId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "commerce_project_settings"`)
    }
}

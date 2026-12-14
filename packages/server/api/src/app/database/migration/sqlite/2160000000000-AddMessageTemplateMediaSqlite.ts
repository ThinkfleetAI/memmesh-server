import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Sqlite counterpart of AddMessageTemplateMedia. SQLite lacks
 * `ADD COLUMN IF NOT EXISTS`, so we swallow duplicate-column errors
 * — this keeps re-runs idempotent in dev. Both columns store JSON as TEXT.
 */
export class AddMessageTemplateMediaSqlite2160000000000 implements MigrationInterface {
    name = 'AddMessageTemplateMediaSqlite2160000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const table = await queryRunner.getTable('clawdbot_message_template')
        if (!table) {
            // Dev sqlite where the base table was created by TypeORM auto-sync
            // and the entity already includes the new columns — nothing to do.
            return
        }
        const addIfMissing = async (col: string, ddl: string) => {
            const exists = table.columns.some((c) => c.name === col)
            if (!exists) {
                await queryRunner.query(`ALTER TABLE "clawdbot_message_template" ADD COLUMN ${ddl}`)
            }
        }
        await addIfMissing('mediaAssetIds', '"mediaAssetIds" text')
        await addIfMissing('rcsContent', '"rcsContent" text')
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // SQLite prior to 3.35 couldn't drop columns reliably — skip.
    }
}

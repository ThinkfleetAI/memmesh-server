import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Tamper-evidence hash chain for memory_audit_event. The engine
 * (thinkfleet-memory-engine #73) now writes `rowHash` + `prevHash` on every
 * audit row it inserts — a per-platform SHA-256 chain where editing a row
 * changes its hash and deleting/reordering breaks the linkage.
 *
 * The SaaS owns this table's schema via TypeORM (the engine's embedded 0008
 * migration only runs on self-hosted deployments), exactly like
 * memory_decision_link / platform_license_state. Without these columns the
 * engine's audit INSERT references non-existent columns and EVERY audit write
 * fails. Nullable so it can't block on pre-existing (unchained) rows; the chain
 * begins with the first row written after this lands.
 */
export class AddAuditHashChain3590000000000 implements MigrationInterface {
    name = 'AddAuditHashChain3590000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "memory_audit_event"
                ADD COLUMN IF NOT EXISTS "rowHash"  varchar(64),
                ADD COLUMN IF NOT EXISTS "prevHash" varchar(64)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "memory_audit_event"
                DROP COLUMN IF EXISTS "rowHash",
                DROP COLUMN IF EXISTS "prevHash"
        `)
    }
}

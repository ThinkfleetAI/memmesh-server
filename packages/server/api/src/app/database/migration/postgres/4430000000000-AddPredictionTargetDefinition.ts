import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Derived target definitions — the column that widens what a target can ask.
 *
 * `eventType` and `attributeKey` bind a target to something already RECORDED,
 * which makes the predictable set a subset of the observed set. The trap is
 * sharper than it looks: to predict churn under that model a customer would
 * have to emit a `churn` event, meaning they had already computed the answer
 * and there was nothing left to predict. Every target people actually want —
 * churn, reactivation, escalation, high-value — is derived FROM the stream
 * rather than present IN it.
 *
 * `definition` holds that derivation as JSONB (the AST in the engine's
 * crates/memory-retrieve/src/mining/target_definition.rs). JSONB rather than a
 * set of typed columns because the AST is recursive — `then` nests definitions
 * — and a recursive structure in columns is a join table plus a reassembly
 * step, for a value that is always read and written whole.
 *
 * Nullable, no default, no backfill. A target either derives its label or reads
 * it, and the engine rejects a row that tries to do both; existing literal
 * targets are untouched and keep working exactly as before.
 *
 * Schema-ownership mirrors AddPredictionTargetRegistry4410000000000: TypeORM
 * owns it here and the engine carries byte-identical IF NOT EXISTS DDL as
 * embedded sqlx migration 0022_prediction_target_definition.sql, so a
 * standalone engine is self-sufficient. Whichever runs first wins; because the
 * DDL matches there is no drift.
 *
 * This migration exists because the engine shipped its half first. The engine
 * self-migrates on boot, so the column would have appeared either way — and
 * that is exactly the failure mode worth avoiding: a column present in every
 * running environment but absent from the schema this repo believes it owns,
 * discovered later by whoever tries to reconcile them.
 */
export class AddPredictionTargetDefinition4430000000000 implements MigrationInterface {
    name = 'AddPredictionTargetDefinition4430000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "memory_prediction_target"
                ADD COLUMN IF NOT EXISTS "definition" JSONB
        `)
        await queryRunner.query(`
            COMMENT ON COLUMN "memory_prediction_target"."definition" IS
                'Derived target AST (target_definition.rs). Present, it replaces eventType/attributeKey — the definition names everything it reads, and validation rejects a row carrying both.'
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "memory_prediction_target" DROP COLUMN IF EXISTS "definition"
        `)
    }
}

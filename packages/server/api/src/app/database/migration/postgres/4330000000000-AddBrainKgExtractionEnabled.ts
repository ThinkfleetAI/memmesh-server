import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Per-brain LLM knowledge-graph extraction toggle (P3).
 *
 * brain.kgExtractionEnabled is a NULLABLE boolean tri-state:
 *   - null  → inherit the engine's global default (MEMORY_LLM_EXTRACTION_ENABLED),
 *             so every existing brain is unchanged by this migration.
 *   - true  → force the KG pass on for this brain; the observe path meters
 *             EXTRACT_KG per saved item.
 *   - false → force it off.
 *
 * Deliberately no DEFAULT: a default of false/true would flip behaviour for all
 * existing brains at once. Absence of a value must mean "inherit", which is
 * exactly what NULL encodes here.
 */
export class AddBrainKgExtractionEnabled4330000000000 implements MigrationInterface {
    name = 'AddBrainKgExtractionEnabled4330000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "brain"
        ADD COLUMN "kgExtractionEnabled" boolean
    `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "brain"
        DROP COLUMN IF EXISTS "kgExtractionEnabled"
    `)
    }
}

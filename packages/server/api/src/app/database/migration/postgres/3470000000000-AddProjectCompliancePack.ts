import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 3g v4 — per-project pack enablement.
 *
 * Today the Rust pack registry runs every loaded pack against every
 * project. That works for a single-tenant demo but doesn't fit the
 * product positioning: a project running a sales chatbot doesn't
 * want HIPAA redaction, and a project running a clinical workflow
 * doesn't want it optional.
 *
 * This table is the source of truth for "which packs are active in
 * project X." The Rust hook fan-out reads it (best-effort with an
 * in-memory cache, since reads are hot-path) and only invokes the
 * subset of packs enabled for the project.
 *
 * `config` is per-project pack config — e.g. a healthcare pack might
 * carry `{ "deidentificationMode": "safe-harbor" }`. Schema is
 * pack-owned; the engine treats it as opaque JSON.
 */
export class AddProjectCompliancePack3470000000000 implements MigrationInterface {
    name = 'AddProjectCompliancePack3470000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "project_compliance_pack" (
                "id"            varchar(21)   PRIMARY KEY,
                "created"       timestamp with time zone NOT NULL DEFAULT now(),
                "updated"       timestamp with time zone NOT NULL DEFAULT now(),
                "platformId"    varchar(21)   NOT NULL,
                "projectId"     varchar(21)   NOT NULL,
                "packId"        text          NOT NULL,
                "enabled"       boolean       NOT NULL DEFAULT true,
                "config"        jsonb         NOT NULL DEFAULT '{}'::jsonb,
                "enabledByUserId" varchar(21) NULL
            )
        `)
        // One row per (project, pack). Toggling enabled is an UPDATE,
        // not a delete-and-reinsert, so per-project config survives.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_project_compliance_pack_unique"
              ON "project_compliance_pack" ("projectId", "packId")
        `)
        // Hot-path: "give me enabled packs for project X."
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_project_compliance_pack_lookup"
              ON "project_compliance_pack" ("projectId", "enabled")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_project_compliance_pack_lookup"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_project_compliance_pack_unique"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "project_compliance_pack"`)
    }
}

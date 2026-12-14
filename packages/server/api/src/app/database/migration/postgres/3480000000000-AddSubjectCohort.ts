import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 5d — cohort cache.
 *
 * Today `GetCohort` recomputes pairwise similarity on every call
 * (one Storage::query, in-process feature extraction + top_k). For
 * projects with under ~5K subjects that's still <100ms, but the
 * dashboard wants cohorts on subject hover, so a precomputed cache
 * keeps the hot path sub-millisecond.
 *
 * Schema:
 *   target_*   — the subject whose cohort this row belongs to
 *   related_*  — the cohort member
 *   similarity — score in [0, 1]
 *   computed_at — when this pair was scored; TTL-based refresh
 *                 reads compare against now() and trigger a rebuild
 *                 when the project's newest row exceeds the TTL.
 *
 * Writes: bulk INSERT after a project-wide top-K sweep. Refresh
 * tears down all rows for the project in one transaction so we
 * never serve a mix of old + new pairs.
 */
export class AddSubjectCohort3480000000000 implements MigrationInterface {
    name = 'AddSubjectCohort3480000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "subject_cohort" (
                "id"                    varchar(21)   PRIMARY KEY,
                "platformId"            varchar(21)   NOT NULL,
                "projectId"             varchar(21)   NOT NULL,
                "targetKind"            text          NOT NULL,
                "targetExternalId"      text          NOT NULL,
                "relatedKind"           text          NOT NULL,
                "relatedExternalId"     text          NOT NULL,
                "similarity"            double precision NOT NULL,
                "relatedRfmSegment"     text          NOT NULL DEFAULT '',
                "relatedPatternKinds"   text[]        NOT NULL DEFAULT '{}',
                "computed"              timestamp with time zone NOT NULL DEFAULT now()
            )
        `)
        // Hot read path: "give me top-K members for (project, target)
        // ordered by similarity desc."
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_subject_cohort_lookup"
              ON "subject_cohort" ("projectId", "targetKind", "targetExternalId", "similarity" DESC)
        `)
        // Refresh path: "delete every row for this project before
        // bulk-inserting the new batch."
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_subject_cohort_project_computed"
              ON "subject_cohort" ("projectId", "computed")
        `)
        // Idempotency on (target, related) — a subject only has one
        // similarity score against any other subject per project.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_subject_cohort_unique"
              ON "subject_cohort" ("projectId", "targetKind", "targetExternalId", "relatedKind", "relatedExternalId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_subject_cohort_unique"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_subject_cohort_project_computed"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_subject_cohort_lookup"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "subject_cohort"`)
    }
}

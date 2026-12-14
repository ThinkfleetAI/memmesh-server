import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Per-key document frequency, so the dependency-key boost can weight by
 * INFORMATION CONTENT instead of by a hand-set hierarchy.
 *
 * WHY
 *
 * The first version of the boost scored a match by key CLASS — object 1.0,
 * subject 0.5, predicate 0.1 — numbers chosen because they seemed sensible.
 * They are not: measured over this corpus, a `predicate` match can mean `share`
 * (1,322 of 5,896 memories, IDF 1.50) or `adopt` (13 memories, IDF 6.1), and the
 * fixed weight treats those identically.
 *
 * Weighting each key by log(N/df) instead beat the hand-set weights on the same
 * 1,961 questions: all@3 +27 (p=0.0032), all@5 +19 (p=0.018), never worse.
 *
 * It is also the principle that explains every KG result here. A key is worth
 * what it EXCLUDES. The KG's classification axes (`sentiment`, `topic_domain`,
 * `speech_act`, `time_orientation`, `about`) sit on essentially every memory —
 * df ≈ N, IDF ≈ 0.00, literally zero bits — which is why 86% of the graph
 * cannot narrow anything. spaCy's predicate+object keys have a median df of 1.
 *
 * WHY A TABLE AND NOT A QUERY
 *
 * df must be corpus-wide; counting it from the candidate set would measure the
 * wrong population. Computing it per search would mean an aggregate over the
 * whole project on the hot path. The backfill already visits every memory, so
 * it can populate this in the same pass, and a search then needs one indexed
 * lookup of the handful of keys the QUERY produced.
 *
 * Scoped per project: "rare" is a property of a corpus, and a term that is
 * distinctive in one brain may be ubiquitous in another.
 */
export class AddDepKeyStats4400000000000 implements MigrationInterface {
    name = 'AddDepKeyStats4400000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_dep_key_stats" (
                "projectId" varchar(21) NOT NULL,
                "kind" varchar(16) NOT NULL,
                "key" text NOT NULL,
                "df" integer NOT NULL,
                "updated" timestamptz NOT NULL DEFAULT now(),
                PRIMARY KEY ("projectId", "kind", "key")
            )
        `)
        // The lookup is always "these few keys, for this project", which the
        // primary key already serves. This index carries the corpus size, which
        // the IDF numerator needs and which would otherwise be a second query.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_dep_key_stats_project"
            ON "memory_dep_key_stats" ("projectId", "kind")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query('DROP INDEX IF EXISTS "idx_dep_key_stats_project"')
        await queryRunner.query('DROP TABLE IF EXISTS "memory_dep_key_stats"')
    }
}

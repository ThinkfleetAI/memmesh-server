import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * A typed knowledge graph layered on top of the hierarchical, bi-temporal
 * memory established by previous migrations.
 *
 * Two tables:
 *   - memory_entity — canonical typed entities (people, orgs, products, etc.)
 *     scoped by the existing hierarchy (Platform / Project / Agent / User /
 *     Session) and tracked bi-temporally (validFrom / validTo — matching the
 *     column naming established for clawdbot_memory_item in 2460000000000).
 *   - memory_edge — subject_entity → predicate → (object_entity | objectLiteral)
 *     with the same scope + bi-temporal columns; optional FK back to the
 *     source memory item that gave rise to the edge (provenance).
 *
 * PATENT NOTE: The combination — typed entity-relationship graph anchored to
 * an organizational/workflow hierarchy with bi-temporal validity *and* a
 * provenance link back to source memories — is the candidate continuation
 * claim that distinguishes this architecture from flat bi-temporal graphs
 * (Graphiti / Zep). The graph respects org-chart cascading visibility *and*
 * carries the audit trail back to what was said when.
 */
export class AddMemoryGraph3140000000000 implements MigrationInterface {
    name = 'AddMemoryGraph3140000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ─── memory_entity ───────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_entity" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21),
                "locationId" varchar(21),
                "chatbotId" varchar(21),
                "chatIdentityId" varchar(21),
                "scope" varchar NOT NULL DEFAULT 'project',
                "type" varchar NOT NULL,
                "canonicalName" varchar NOT NULL,
                "aliases" text[] NOT NULL DEFAULT '{}',
                "description" text,
                "metadata" jsonb,
                "validFrom" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "validTo" TIMESTAMP WITH TIME ZONE,
                "supersededById" varchar(21)
            )
        `)

        // Case-insensitive lookup on canonical name (the primary resolve path).
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_entity_name_lower"
            ON "memory_entity" ("platformId", "type", LOWER("canonicalName"))
        `)
        // Alias lookup. GIN on text[] lets resolution match "Sarah" → an entity
        // whose canonicalName is "Sarah Chen" and aliases include "Sarah".
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_entity_aliases"
            ON "memory_entity" USING GIN ("aliases")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_entity_scope"
            ON "memory_entity" ("platformId", "projectId", "scope")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_entity_validity"
            ON "memory_entity" ("platformId", "validFrom", "validTo")
        `)

        // ─── memory_edge ─────────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_edge" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21),
                "locationId" varchar(21),
                "chatbotId" varchar(21),
                "chatIdentityId" varchar(21),
                "scope" varchar NOT NULL DEFAULT 'project',
                "subjectId" varchar(21) NOT NULL,
                "predicate" varchar NOT NULL,
                "objectId" varchar(21),
                "objectLiteral" text,
                "weight" real NOT NULL DEFAULT 1.0,
                "sourceMemoryId" varchar(21),
                "metadata" jsonb,
                "validFrom" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "validTo" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "fk_memory_edge_subject"
                    FOREIGN KEY ("subjectId")
                    REFERENCES "memory_entity"("id")
                    ON DELETE CASCADE,
                CONSTRAINT "fk_memory_edge_object"
                    FOREIGN KEY ("objectId")
                    REFERENCES "memory_entity"("id")
                    ON DELETE SET NULL,
                CONSTRAINT "fk_memory_edge_source_memory"
                    FOREIGN KEY ("sourceMemoryId")
                    REFERENCES "clawdbot_memory_item"("id")
                    ON DELETE SET NULL,
                -- An edge must have either an entity object OR a literal value,
                -- never both null and never both set.
                CONSTRAINT "chk_memory_edge_object_xor_literal"
                    CHECK (
                        ("objectId" IS NOT NULL AND "objectLiteral" IS NULL)
                     OR ("objectId" IS NULL AND "objectLiteral" IS NOT NULL)
                    )
            )
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_edge_subject"
            ON "memory_edge" ("subjectId", "predicate")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_edge_object"
            ON "memory_edge" ("objectId")
            WHERE "objectId" IS NOT NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_edge_scope"
            ON "memory_edge" ("platformId", "projectId", "scope")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_edge_predicate"
            ON "memory_edge" ("platformId", "predicate")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_edge_validity"
            ON "memory_edge" ("platformId", "validFrom", "validTo")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_edge_source_memory"
            ON "memory_edge" ("sourceMemoryId")
            WHERE "sourceMemoryId" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_edge"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_entity"`)
    }
}

import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Phase 3j — user-defined alert rules.
 *
 * `memory_alert_rule` stores per-project rules that the alert
 * evaluator runs against every memory_event. A rule has:
 *
 *   trigger   — JSON discriminated union (engine-event, memory-value,
 *               segment-change, pattern-emerged, scheduled, composite)
 *   filter    — optional subject / category / metadata match
 *   notify    — array of NotificationChannel
 *   throttle  — dedup config
 *
 * `memory_alert_fire` is the per-fire history so the evaluator can
 * enforce throttling and the user can audit who got notified about
 * what.
 */
export class AddMemoryAlertRule3460000000000 implements MigrationInterface {
    name = 'AddMemoryAlertRule3460000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_alert_rule" (
                "id"            varchar(21)   PRIMARY KEY,
                "created"       timestamp with time zone NOT NULL DEFAULT now(),
                "updated"       timestamp with time zone NOT NULL DEFAULT now(),
                "platformId"    varchar(21)   NOT NULL,
                "projectId"     varchar(21)   NOT NULL,
                "name"          text          NOT NULL,
                "description"   text          NULL,
                "enabled"       boolean       NOT NULL DEFAULT true,
                "trigger"       jsonb         NOT NULL,
                "filter"        jsonb         NULL,
                "notify"        jsonb         NOT NULL,
                "throttle"      jsonb         NULL,
                "createdByUserId" varchar(21) NULL
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_alert_rule_project_enabled"
              ON "memory_alert_rule" ("projectId", "enabled")
        `)

        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "memory_alert_fire" (
                "id"            varchar(21)   PRIMARY KEY,
                "created"       timestamp with time zone NOT NULL DEFAULT now(),
                "updated"       timestamp with time zone NOT NULL DEFAULT now(),
                "platformId"    varchar(21)   NOT NULL,
                "projectId"     varchar(21)   NOT NULL,
                "alertRuleId"   varchar(21)   NOT NULL,
                "eventId"       varchar(21)   NULL,
                "dedupeKey"     text          NOT NULL,
                "deliveryResults" jsonb       NOT NULL DEFAULT '[]'::jsonb,
                "firedAt"       timestamp with time zone NOT NULL DEFAULT now()
            )
        `)
        // Throttling lookup: "has this rule fired for this dedupe key
        // in the cooldown window?"
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_memory_alert_fire_throttle"
              ON "memory_alert_fire" ("alertRuleId", "dedupeKey", "firedAt" DESC)
        `)
        // FK on rule (cascade so deleting a rule cleans its fire history).
        await queryRunner.query(`
            ALTER TABLE "memory_alert_fire"
            ADD CONSTRAINT "fk_memory_alert_fire_rule"
            FOREIGN KEY ("alertRuleId") REFERENCES "memory_alert_rule"("id") ON DELETE CASCADE
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE IF EXISTS "memory_alert_fire" DROP CONSTRAINT IF EXISTS "fk_memory_alert_fire_rule"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_alert_fire_throttle"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_alert_fire"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_memory_alert_rule_project_enabled"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "memory_alert_rule"`)
    }
}

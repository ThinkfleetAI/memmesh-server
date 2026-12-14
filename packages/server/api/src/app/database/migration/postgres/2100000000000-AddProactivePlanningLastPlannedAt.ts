import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Proactive planning cooldown column.
 *
 * The autonomous loop's new planNextActions phase runs a Haiku 4.5 call on
 * leaf-position wakeups to generate 1-3 concrete next-action tasks on the
 * kanban Backlog. Without a cooldown, a position on a 5-min heartbeat would
 * make 12 planning calls per hour — the same runaway shape as the 2026-04
 * outage that forced the decomposition cooldown.
 *
 * `lastPlannedAt` is the stamp the service checks; 30 min between calls
 * is enforced in `proactive-planning-service.ts`.
 *
 * Paired with the new BlockedPositionReason surface in
 * `blocked-position-service.ts` — no schema change there, the new activity
 * event types (escalation.created, tasks.planned) fit in the existing
 * `org_activity_log.eventType` varchar(64) column.
 */
export class AddProactivePlanningLastPlannedAt2100000000000 implements MigrationInterface {
    name = 'AddProactivePlanningLastPlannedAt2100000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "org_position"
            ADD COLUMN IF NOT EXISTS "lastPlannedAt" TIMESTAMP WITH TIME ZONE
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "org_position" DROP COLUMN IF EXISTS "lastPlannedAt"`)
    }
}

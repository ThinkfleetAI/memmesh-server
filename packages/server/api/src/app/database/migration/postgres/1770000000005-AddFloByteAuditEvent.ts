import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddFloByteAuditEvent1770000000005 implements MigrationInterface {
    name = 'AddFloByteAuditEvent1770000000005'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "flobyte_audit_event" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying,
                "userId" character varying,
                "userEmail" character varying,
                "projectDisplayName" character varying,
                "action" character varying NOT NULL,
                "data" jsonb,
                "ip" character varying,
                CONSTRAINT "PK_flobyte_audit_event" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_flobyte_audit_event_platform_action"
            ON "flobyte_audit_event" ("platformId", "action")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_flobyte_audit_event_platform_user_action"
            ON "flobyte_audit_event" ("platformId", "userId", "action")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_flobyte_audit_event_platform_user_action"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_flobyte_audit_event_platform_action"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "flobyte_audit_event"`)
    }
}

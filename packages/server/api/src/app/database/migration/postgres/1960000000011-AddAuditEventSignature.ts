import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAuditEventSignature1960000000011 implements MigrationInterface {
    name = 'AddAuditEventSignature1960000000011'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_audit_event"
            ADD COLUMN IF NOT EXISTS "signature" character varying
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_audit_event" DROP COLUMN IF EXISTS "signature"`)
    }
}

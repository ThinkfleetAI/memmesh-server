import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddManualEntryFieldsToKbDocument1960000000006 implements MigrationInterface {
    name = 'AddManualEntryFieldsToKbDocument1960000000006'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "knowledge_base_document"
            ADD COLUMN "addedByUserId" character varying(21),
            ADD COLUMN "addedByName" character varying(256)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "knowledge_base_document"
            DROP COLUMN "addedByName",
            DROP COLUMN "addedByUserId"
        `)
    }
}

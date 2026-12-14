import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddPhoneNumberChannelBindingsSqlite2410000000000 implements MigrationInterface {
    name = 'AddPhoneNumberChannelBindingsSqlite2410000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "phone_number" ADD COLUMN "inboundCallAgentId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "phone_number" ADD COLUMN "outboundCallAgentId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "phone_number" ADD COLUMN "inboundSmsAgentId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "phone_number" ADD COLUMN "outboundSmsAgentId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "phone_number" ADD COLUMN "allowedInboundCountries" text NOT NULL DEFAULT '[]'`)
        await queryRunner.query(`ALTER TABLE "phone_number" ADD COLUMN "allowedOutboundCountries" text NOT NULL DEFAULT '[]'`)
        await queryRunner.query(`CREATE INDEX "idx_phone_number_inbound_call_agent" ON "phone_number" ("inboundCallAgentId")`)
        await queryRunner.query(`CREATE INDEX "idx_phone_number_outbound_call_agent" ON "phone_number" ("outboundCallAgentId")`)
        await queryRunner.query(`CREATE INDEX "idx_phone_number_inbound_sms_agent" ON "phone_number" ("inboundSmsAgentId")`)
        await queryRunner.query(`CREATE INDEX "idx_phone_number_outbound_sms_agent" ON "phone_number" ("outboundSmsAgentId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_phone_number_outbound_sms_agent"`)
        await queryRunner.query(`DROP INDEX "idx_phone_number_inbound_sms_agent"`)
        await queryRunner.query(`DROP INDEX "idx_phone_number_outbound_call_agent"`)
        await queryRunner.query(`DROP INDEX "idx_phone_number_inbound_call_agent"`)
        await queryRunner.query(`ALTER TABLE "phone_number" DROP COLUMN "allowedOutboundCountries"`)
        await queryRunner.query(`ALTER TABLE "phone_number" DROP COLUMN "allowedInboundCountries"`)
        await queryRunner.query(`ALTER TABLE "phone_number" DROP COLUMN "outboundSmsAgentId"`)
        await queryRunner.query(`ALTER TABLE "phone_number" DROP COLUMN "inboundSmsAgentId"`)
        await queryRunner.query(`ALTER TABLE "phone_number" DROP COLUMN "outboundCallAgentId"`)
        await queryRunner.query(`ALTER TABLE "phone_number" DROP COLUMN "inboundCallAgentId"`)
    }
}

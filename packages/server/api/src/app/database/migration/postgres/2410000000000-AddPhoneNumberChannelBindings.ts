import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddPhoneNumberChannelBindings2410000000000 implements MigrationInterface {
    name = 'AddPhoneNumberChannelBindings2410000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "phone_number"
                ADD COLUMN "inboundCallAgentId" character varying(21),
                ADD COLUMN "outboundCallAgentId" character varying(21),
                ADD COLUMN "inboundSmsAgentId" character varying(21),
                ADD COLUMN "outboundSmsAgentId" character varying(21),
                ADD COLUMN "allowedInboundCountries" jsonb NOT NULL DEFAULT '[]',
                ADD COLUMN "allowedOutboundCountries" jsonb NOT NULL DEFAULT '[]'
        `)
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
        await queryRunner.query(`
            ALTER TABLE "phone_number"
                DROP COLUMN "allowedOutboundCountries",
                DROP COLUMN "allowedInboundCountries",
                DROP COLUMN "outboundSmsAgentId",
                DROP COLUMN "inboundSmsAgentId",
                DROP COLUMN "outboundCallAgentId",
                DROP COLUMN "inboundCallAgentId"
        `)
    }
}

import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddClawdbotAgentCredential1775000000001 implements MigrationInterface {
    name = 'AddClawdbotAgentCredential1775000000001'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "clawdbot_agent_credential" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "chatbotId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "credentialType" varchar NOT NULL,
                "encryptedValue" text NOT NULL,
                "lastRotated" TIMESTAMP WITH TIME ZONE,
                "expiresAt" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "fk_agent_credential_chatbot_id" FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id") ON DELETE CASCADE
            )
        `)

        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_agent_credential_chatbot_id" ON "clawdbot_agent_credential" ("chatbotId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_agent_credential_chatbot_type" ON "clawdbot_agent_credential" ("chatbotId", "credentialType")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "uq_agent_credential_chatbot_type"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_agent_credential_chatbot_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "clawdbot_agent_credential"`)
    }
}

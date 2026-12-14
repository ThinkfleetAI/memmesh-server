import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddPersonaIdToChatbot1777000000001 implements MigrationInterface {
    name = 'AddPersonaIdToChatbot1777000000001'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chatbot"
            ADD COLUMN IF NOT EXISTS "personaId" VARCHAR(21)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_chatbot_persona_id"
            ON "chatbot" ("personaId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_chatbot_persona_id"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "personaId"`)
    }
}

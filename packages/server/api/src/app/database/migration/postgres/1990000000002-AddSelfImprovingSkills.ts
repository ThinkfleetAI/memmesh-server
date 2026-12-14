import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddSelfImprovingSkills1990000000002 implements MigrationInterface {
    name = 'AddSelfImprovingSkills1990000000002'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "chatbot_skill"
            ADD COLUMN IF NOT EXISTS "sourceType" VARCHAR(32) NOT NULL DEFAULT 'manual'
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_skill"
            ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_skill"
            ADD COLUMN IF NOT EXISTS "pitfalls" JSONB
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_skill"
            ADD COLUMN IF NOT EXISTS "triggerPatterns" JSONB
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_skill"
            ADD COLUMN IF NOT EXISTS "toolSequence" JSONB
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_skill"
            ADD COLUMN IF NOT EXISTS "executionStats" JSONB
        `)
        await queryRunner.query(`
            ALTER TABLE "chatbot_skill"
            ADD COLUMN IF NOT EXISTS "parentSkillId" VARCHAR(21)
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot_skill" DROP COLUMN IF EXISTS "parentSkillId"`)
        await queryRunner.query(`ALTER TABLE "chatbot_skill" DROP COLUMN IF EXISTS "executionStats"`)
        await queryRunner.query(`ALTER TABLE "chatbot_skill" DROP COLUMN IF EXISTS "toolSequence"`)
        await queryRunner.query(`ALTER TABLE "chatbot_skill" DROP COLUMN IF EXISTS "triggerPatterns"`)
        await queryRunner.query(`ALTER TABLE "chatbot_skill" DROP COLUMN IF EXISTS "pitfalls"`)
        await queryRunner.query(`ALTER TABLE "chatbot_skill" DROP COLUMN IF EXISTS "version"`)
        await queryRunner.query(`ALTER TABLE "chatbot_skill" DROP COLUMN IF EXISTS "sourceType"`)
    }
}

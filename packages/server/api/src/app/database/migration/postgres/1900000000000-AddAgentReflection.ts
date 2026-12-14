import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddAgentReflection1900000000000 implements MigrationInterface {
    name = 'AddAgentReflection1900000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "reflectionEnabled" boolean DEFAULT false`)
        await queryRunner.query(`ALTER TABLE "chatbot" ADD COLUMN IF NOT EXISTS "reflectionDepth" integer DEFAULT 1`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "reflectionDepth"`)
        await queryRunner.query(`ALTER TABLE "chatbot" DROP COLUMN IF EXISTS "reflectionEnabled"`)
    }
}

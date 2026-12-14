import { MigrationInterface, QueryRunner } from 'typeorm'

export class ExtendTodoForClawdbot1775000000004 implements MigrationInterface {
    name = 'ExtendTodoForClawdbot1775000000004'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "todo" ADD COLUMN IF NOT EXISTS "chatbotId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "todo" ADD COLUMN IF NOT EXISTS "priority" varchar(20)`)
        await queryRunner.query(`ALTER TABLE "todo" ADD COLUMN IF NOT EXISTS "urgency" varchar(20)`)
        await queryRunner.query(`ALTER TABLE "todo" ADD COLUMN IF NOT EXISTS "taskType" varchar(30)`)
        await queryRunner.query(`ALTER TABLE "todo" ADD COLUMN IF NOT EXISTS "labels" jsonb`)
        await queryRunner.query(`ALTER TABLE "todo" ADD COLUMN IF NOT EXISTS "parentTodoId" varchar(21)`)
        await queryRunner.query(`ALTER TABLE "todo" ADD COLUMN IF NOT EXISTS "deliverables" jsonb`)
        await queryRunner.query(`ALTER TABLE "todo" ADD COLUMN IF NOT EXISTS "externalSource" varchar(20)`)
        await queryRunner.query(`ALTER TABLE "todo" ADD COLUMN IF NOT EXISTS "externalId" varchar(255)`)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_todo_chatbot_id" ON "todo" ("chatbotId")
        `)

        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_todo_parent_todo_id" ON "todo" ("parentTodoId")
        `)

        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "todo"
                ADD CONSTRAINT "fk_todo_chatbot_id"
                FOREIGN KEY ("chatbotId") REFERENCES "chatbot"("id")
                ON DELETE SET NULL;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `)

        await queryRunner.query(`
            DO $$ BEGIN
                ALTER TABLE "todo"
                ADD CONSTRAINT "fk_todo_parent_todo_id"
                FOREIGN KEY ("parentTodoId") REFERENCES "todo"("id")
                ON DELETE SET NULL;
            EXCEPTION WHEN duplicate_object THEN NULL;
            END $$;
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "todo" DROP CONSTRAINT IF EXISTS "fk_todo_parent_todo_id"`)
        await queryRunner.query(`ALTER TABLE "todo" DROP CONSTRAINT IF EXISTS "fk_todo_chatbot_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_todo_parent_todo_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_todo_chatbot_id"`)
        await queryRunner.query(`
            ALTER TABLE "todo"
            DROP COLUMN IF EXISTS "externalId",
            DROP COLUMN IF EXISTS "externalSource",
            DROP COLUMN IF EXISTS "deliverables",
            DROP COLUMN IF EXISTS "parentTodoId",
            DROP COLUMN IF EXISTS "labels",
            DROP COLUMN IF EXISTS "taskType",
            DROP COLUMN IF EXISTS "urgency",
            DROP COLUMN IF EXISTS "priority",
            DROP COLUMN IF EXISTS "chatbotId"
        `)
    }
}

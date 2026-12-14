import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddDocumentTemplate1810000000000 implements MigrationInterface {
    name = 'AddDocumentTemplate1810000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "document_template" (
                "id" varchar(21) NOT NULL,
                "created" timestamptz NOT NULL DEFAULT now(),
                "updated" timestamptz NOT NULL DEFAULT now(),
                "projectId" varchar(21) NOT NULL,
                "name" varchar NOT NULL,
                "description" text NOT NULL DEFAULT '',
                "type" varchar(32) NOT NULL,
                "category" varchar(32) NOT NULL,
                "fields" jsonb NOT NULL DEFAULT '[]',
                "content" text NOT NULL DEFAULT '',
                "fileUrl" varchar NULL,
                "thumbnail" varchar NULL,
                "version" integer NOT NULL DEFAULT 1,
                "isSystem" boolean NOT NULL DEFAULT false,
                CONSTRAINT "pk_document_template" PRIMARY KEY ("id"),
                CONSTRAINT "fk_document_template_project_id" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_document_template_project_id" ON "document_template" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_document_template_type" ON "document_template" ("type")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_document_template_category" ON "document_template" ("category")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "document_template"`)
    }
}

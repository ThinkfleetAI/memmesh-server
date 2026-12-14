import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddBrainSqlite3600000000000 implements MigrationInterface {
    name = 'AddBrainSqlite3600000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "brain" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "externalId" varchar NOT NULL,
                "name" varchar NOT NULL,
                "domain" varchar,
                "brainInterface" varchar NOT NULL,
                "version" varchar NOT NULL,
                "visibility" varchar NOT NULL,
                "status" varchar NOT NULL,
                "rightsAttested" boolean NOT NULL DEFAULT (0),
                "card" text,
                CONSTRAINT "FK_brain_project" FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "brain_project_id" ON "brain" ("projectId")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "brain_project_id_external_id" ON "brain" ("projectId", "externalId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            DROP INDEX "brain_project_id_external_id"
        `)
        await queryRunner.query(`
            DROP INDEX "brain_project_id"
        `)
        await queryRunner.query(`
            DROP TABLE "brain"
        `)
    }
}

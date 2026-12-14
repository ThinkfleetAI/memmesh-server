import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddBrain3600000000000 implements MigrationInterface {
    name = 'AddBrain3600000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      CREATE TABLE "brain" (
        "id" character varying(21) NOT NULL,
        "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "projectId" character varying(21) NOT NULL,
        "externalId" character varying NOT NULL,
        "name" character varying NOT NULL,
        "domain" character varying,
        "brainInterface" character varying NOT NULL,
        "version" character varying NOT NULL,
        "visibility" character varying NOT NULL,
        "status" character varying NOT NULL,
        "rightsAttested" boolean NOT NULL DEFAULT false,
        "card" jsonb,
        CONSTRAINT "PK_brain_id" PRIMARY KEY ("id")
      )
    `)
        await queryRunner.query(`
      CREATE INDEX "brain_project_id" ON "brain" ("projectId")
    `)
        await queryRunner.query(`
      CREATE UNIQUE INDEX "brain_project_id_external_id" ON "brain" ("projectId", "externalId")
    `)
        await queryRunner.query(`
      ALTER TABLE "brain"
      ADD CONSTRAINT "FK_brain_project" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
    `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "brain" DROP CONSTRAINT "FK_brain_project"
    `)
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

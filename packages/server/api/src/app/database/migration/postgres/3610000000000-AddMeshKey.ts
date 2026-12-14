import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMeshKey3610000000000 implements MigrationInterface {
    name = 'AddMeshKey3610000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      CREATE TABLE "mesh_key" (
        "id" character varying(21) NOT NULL,
        "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "projectId" character varying(21) NOT NULL,
        "displayName" character varying NOT NULL,
        "prefix" character varying NOT NULL,
        "hashedValue" character varying NOT NULL,
        "lastUsedAt" TIMESTAMP WITH TIME ZONE,
        "revoked" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_mesh_key_id" PRIMARY KEY ("id")
      )
    `)
        await queryRunner.query(`
      CREATE INDEX "mesh_key_project_id" ON "mesh_key" ("projectId")
    `)
        await queryRunner.query(`
      CREATE UNIQUE INDEX "mesh_key_hashed_value" ON "mesh_key" ("hashedValue")
    `)
        await queryRunner.query(`
      ALTER TABLE "mesh_key"
      ADD CONSTRAINT "FK_mesh_key_project" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
    `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
      ALTER TABLE "mesh_key" DROP CONSTRAINT "FK_mesh_key_project"
    `)
        await queryRunner.query(`
      DROP INDEX "mesh_key_hashed_value"
    `)
        await queryRunner.query(`
      DROP INDEX "mesh_key_project_id"
    `)
        await queryRunner.query(`
      DROP TABLE "mesh_key"
    `)
    }
}

import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMeshKeySqlite3610000000000 implements MigrationInterface {
    name = 'AddMeshKeySqlite3610000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "mesh_key" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "displayName" varchar NOT NULL,
                "prefix" varchar NOT NULL,
                "hashedValue" varchar NOT NULL,
                "lastUsedAt" datetime,
                "revoked" boolean NOT NULL DEFAULT (0),
                CONSTRAINT "FK_mesh_key_project" FOREIGN KEY ("projectId") REFERENCES "project" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "mesh_key_project_id" ON "mesh_key" ("projectId")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX "mesh_key_hashed_value" ON "mesh_key" ("hashedValue")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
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

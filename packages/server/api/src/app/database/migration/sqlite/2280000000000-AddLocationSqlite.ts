import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddLocationSqlite2280000000000 implements MigrationInterface {
    name = 'AddLocationSqlite2280000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "location" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "projectId" varchar(21) NOT NULL,
                "parentLocationId" varchar(21),
                "name" varchar(256) NOT NULL,
                "type" varchar(64) NOT NULL,
                "externalId" varchar(256),
                "metadata" text NOT NULL DEFAULT '{}',
                "timezone" varchar(64),
                "address" text,
                "status" varchar(16) NOT NULL DEFAULT 'active',
                CONSTRAINT "fk_location_parent"
                    FOREIGN KEY ("parentLocationId") REFERENCES "location"("id") ON DELETE SET NULL
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_location_project" ON "location" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_location_parent" ON "location" ("parentLocationId")`)
        await queryRunner.query(`CREATE INDEX "idx_location_project_status" ON "location" ("projectId", "status")`)
        await queryRunner.query(`CREATE INDEX "idx_location_project_external" ON "location" ("projectId", "externalId")`)

        await queryRunner.query(`
            CREATE TABLE "location_member" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "locationId" varchar(21) NOT NULL,
                "userId" varchar(21) NOT NULL,
                "role" varchar(16) NOT NULL,
                "cascade" boolean NOT NULL DEFAULT 0,
                CONSTRAINT "fk_loc_member_location"
                    FOREIGN KEY ("locationId") REFERENCES "location"("id") ON DELETE CASCADE
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_loc_member_location" ON "location_member" ("locationId")`)
        await queryRunner.query(`CREATE INDEX "idx_loc_member_user" ON "location_member" ("userId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX "idx_loc_member_user_location" ON "location_member" ("userId", "locationId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_loc_member_user_location"`)
        await queryRunner.query(`DROP INDEX "idx_loc_member_user"`)
        await queryRunner.query(`DROP INDEX "idx_loc_member_location"`)
        await queryRunner.query(`DROP TABLE "location_member"`)
        await queryRunner.query(`DROP INDEX "idx_location_project_external"`)
        await queryRunner.query(`DROP INDEX "idx_location_project_status"`)
        await queryRunner.query(`DROP INDEX "idx_location_parent"`)
        await queryRunner.query(`DROP INDEX "idx_location_project"`)
        await queryRunner.query(`DROP TABLE "location"`)
    }
}

import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddLocation2280000000000 implements MigrationInterface {
    name = 'AddLocation2280000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "location" (
                "id" character varying(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "projectId" character varying(21) NOT NULL,
                "parentLocationId" character varying(21),
                "name" character varying(256) NOT NULL,
                "type" character varying(64) NOT NULL,
                "externalId" character varying(256),
                "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
                "timezone" character varying(64),
                "address" jsonb,
                "status" character varying(16) NOT NULL DEFAULT 'active'
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_location_project" ON "location" ("projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_location_parent" ON "location" ("parentLocationId")`)
        await queryRunner.query(`CREATE INDEX "idx_location_project_status" ON "location" ("projectId", "status")`)
        await queryRunner.query(`CREATE INDEX "idx_location_project_external" ON "location" ("projectId", "externalId")`)

        await queryRunner.query(`
            CREATE TABLE "location_member" (
                "id" character varying(21) PRIMARY KEY NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "locationId" character varying(21) NOT NULL,
                "userId" character varying(21) NOT NULL,
                "role" character varying(16) NOT NULL,
                "cascade" boolean NOT NULL DEFAULT false
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_loc_member_location" ON "location_member" ("locationId")`)
        await queryRunner.query(`CREATE INDEX "idx_loc_member_user" ON "location_member" ("userId")`)
        await queryRunner.query(`CREATE UNIQUE INDEX "idx_loc_member_user_location" ON "location_member" ("userId", "locationId")`)

        await queryRunner.query(`
            ALTER TABLE "location"
            ADD CONSTRAINT "fk_location_parent"
            FOREIGN KEY ("parentLocationId") REFERENCES "location"("id") ON DELETE SET NULL
        `)
        await queryRunner.query(`
            ALTER TABLE "location_member"
            ADD CONSTRAINT "fk_loc_member_location"
            FOREIGN KEY ("locationId") REFERENCES "location"("id") ON DELETE CASCADE
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "location_member" DROP CONSTRAINT "fk_loc_member_location"`)
        await queryRunner.query(`ALTER TABLE "location" DROP CONSTRAINT "fk_location_parent"`)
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

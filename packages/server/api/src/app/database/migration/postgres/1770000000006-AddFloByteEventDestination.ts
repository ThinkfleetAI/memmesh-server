import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddFloByteEventDestination1770000000006 implements MigrationInterface {
    name = 'AddFloByteEventDestination1770000000006'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "flobyte_event_destination" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying,
                "scope" character varying NOT NULL,
                "events" text[] NOT NULL,
                "url" character varying NOT NULL,
                CONSTRAINT "PK_flobyte_event_destination" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_flobyte_event_destination_platform_scope"
            ON "flobyte_event_destination" ("platformId")
            WHERE scope = 'PLATFORM'
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_event_destination"
            ADD CONSTRAINT "fk_flobyte_event_destination_platform_id"
            FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_event_destination" DROP CONSTRAINT "fk_flobyte_event_destination_platform_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_flobyte_event_destination_platform_scope"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "flobyte_event_destination"`)
    }
}

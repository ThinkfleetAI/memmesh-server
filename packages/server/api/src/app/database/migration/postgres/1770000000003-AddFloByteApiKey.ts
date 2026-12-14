import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddFloByteApiKey1770000000003 implements MigrationInterface {
    name = 'AddFloByteApiKey1770000000003'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "flobyte_api_key" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "displayName" character varying NOT NULL,
                "hashedValue" character varying NOT NULL,
                "truncatedValue" character varying NOT NULL,
                "lastUsedAt" character varying,
                CONSTRAINT "PK_flobyte_api_key" PRIMARY KEY ("id"),
                CONSTRAINT "UQ_flobyte_api_key_hashed_value" UNIQUE ("hashedValue")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_flobyte_api_key_platform_id"
            ON "flobyte_api_key" ("platformId")
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_api_key"
            ADD CONSTRAINT "fk_flobyte_api_key_platform_id"
            FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_api_key" DROP CONSTRAINT "fk_flobyte_api_key_platform_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_flobyte_api_key_platform_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "flobyte_api_key"`)
    }
}

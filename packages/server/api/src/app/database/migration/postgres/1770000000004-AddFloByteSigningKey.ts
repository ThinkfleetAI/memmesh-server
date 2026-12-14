import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddFloByteSigningKey1770000000004 implements MigrationInterface {
    name = 'AddFloByteSigningKey1770000000004'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "flobyte_signing_key" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "displayName" character varying NOT NULL,
                "publicKey" text NOT NULL,
                "algorithm" character varying NOT NULL,
                CONSTRAINT "PK_flobyte_signing_key" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_flobyte_signing_key_platform_id"
            ON "flobyte_signing_key" ("platformId")
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_signing_key"
            ADD CONSTRAINT "fk_flobyte_signing_key_platform_id"
            FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE RESTRICT
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "flobyte_signing_key" DROP CONSTRAINT "fk_flobyte_signing_key_platform_id"`)
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_flobyte_signing_key_platform_id"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "flobyte_signing_key"`)
    }
}

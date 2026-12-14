import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddFloByteCustomDomain1770000000002 implements MigrationInterface {
    name = 'AddFloByteCustomDomain1770000000002'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "flobyte_custom_domain" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "domain" character varying NOT NULL,
                "platformId" character varying(21) NOT NULL,
                "status" character varying NOT NULL,
                CONSTRAINT "PK_flobyte_custom_domain" PRIMARY KEY ("id"),
                CONSTRAINT "flobyte_custom_domain_domain_unique" UNIQUE ("domain")
            )
        `)
        await queryRunner.query(`
            ALTER TABLE "flobyte_custom_domain"
            ADD CONSTRAINT "fk_flobyte_custom_domain_platform_id"
            FOREIGN KEY ("platformId") REFERENCES "platform"("id") ON DELETE CASCADE
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            ALTER TABLE "flobyte_custom_domain"
            DROP CONSTRAINT "fk_flobyte_custom_domain_platform_id"
        `)
        await queryRunner.query(`DROP TABLE IF EXISTS "flobyte_custom_domain"`)
    }
}

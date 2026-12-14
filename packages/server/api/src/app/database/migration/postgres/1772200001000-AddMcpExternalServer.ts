import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMcpExternalServer1772200001000 implements MigrationInterface {
    name = 'AddMcpExternalServer1772200001000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "mcp_external_server" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "mcpServerId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "displayName" character varying NOT NULL,
                "url" character varying NOT NULL,
                "protocol" character varying NOT NULL,
                "authConfig" jsonb NOT NULL,
                "description" character varying,
                "enabled" boolean NOT NULL DEFAULT true,
                CONSTRAINT "PK_mcp_external_server" PRIMARY KEY ("id"),
                CONSTRAINT "fk_mcp_external_server_mcp_server_id" FOREIGN KEY ("mcpServerId") REFERENCES "mcp_server" ("id") ON DELETE CASCADE ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_mcp_external_server_mcp_server_id" ON "mcp_external_server" ("mcpServerId")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_mcp_external_server_project_id" ON "mcp_external_server" ("projectId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_mcp_external_server_project_id"`)
        await queryRunner.query(`DROP INDEX "idx_mcp_external_server_mcp_server_id"`)
        await queryRunner.query(`DROP TABLE "mcp_external_server"`)
    }

}

import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMcpExternalServerSqlite1772200001000 implements MigrationInterface {
    name = 'AddMcpExternalServerSqlite1772200001000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "mcp_external_server" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "mcpServerId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "displayName" varchar NOT NULL,
                "url" varchar NOT NULL,
                "protocol" varchar NOT NULL,
                "authConfig" text NOT NULL,
                "description" varchar,
                "enabled" boolean NOT NULL DEFAULT 1,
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

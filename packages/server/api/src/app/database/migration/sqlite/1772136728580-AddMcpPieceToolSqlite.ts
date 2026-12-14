import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddMcpPieceToolSqlite1772136728580 implements MigrationInterface {
    name = 'AddMcpPieceToolSqlite1772136728580'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "mcp_piece_tool" (
                "id" varchar(21) PRIMARY KEY NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "mcpServerId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "pieceName" varchar NOT NULL,
                "pieceVersion" varchar NOT NULL,
                "actionName" varchar NOT NULL,
                "connectionId" varchar(21),
                "shadowFlowId" varchar(21),
                "allowRuntimeCredentials" boolean NOT NULL DEFAULT 0,
                "displayName" varchar,
                CONSTRAINT "fk_mcp_piece_tool_mcp_server_id" FOREIGN KEY ("mcpServerId") REFERENCES "mcp_server" ("id") ON DELETE CASCADE ON UPDATE NO ACTION,
                CONSTRAINT "fk_mcp_piece_tool_shadow_flow_id" FOREIGN KEY ("shadowFlowId") REFERENCES "flow" ("id") ON DELETE SET NULL ON UPDATE NO ACTION,
                CONSTRAINT "fk_mcp_piece_tool_connection_id" FOREIGN KEY ("connectionId") REFERENCES "app_connection" ("id") ON DELETE SET NULL ON UPDATE NO ACTION
            )
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_mcp_piece_tool_mcp_server_id" ON "mcp_piece_tool" ("mcpServerId")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_mcp_piece_tool_project_id" ON "mcp_piece_tool" ("projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX "idx_mcp_piece_tool_shadow_flow_id" ON "mcp_piece_tool" ("shadowFlowId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_mcp_piece_tool_shadow_flow_id"`)
        await queryRunner.query(`DROP INDEX "idx_mcp_piece_tool_project_id"`)
        await queryRunner.query(`DROP INDEX "idx_mcp_piece_tool_mcp_server_id"`)
        await queryRunner.query(`DROP TABLE "mcp_piece_tool"`)
    }
}

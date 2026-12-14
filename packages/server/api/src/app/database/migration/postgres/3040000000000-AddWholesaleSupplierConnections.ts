import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Wholesale supplier connections (slice 3).
 *
 * Adds `commerce_wholesale_supplier_connection` — per-project records
 * of catalog suppliers the operator buys from (SSActivewear, Sanmar,
 * JDSIndustries, plus a generic catch-all for CSV imports). Distinct
 * from `commerce_platform_connection`: those are outbound resale
 * channels, these are inbound catalog sources.
 *
 * Also extends the `product` table with two nullable FK columns:
 *   - wholesaleSupplierConnectionId → the supplier this product was
 *     imported from (null for operator-authored products)
 *   - wholesaleProductRef → the supplier's own identifier (style code,
 *     SKU, item number); future adapters key off it for refreshes
 *
 * No FK constraints in v1 so deleting a supplier connection doesn't
 * cascade through products — operator can re-link products to a new
 * connection via the UI later. Slice 5+ may add ON DELETE SET NULL.
 */
export class AddWholesaleSupplierConnections3040000000000 implements MigrationInterface {
    name = 'AddWholesaleSupplierConnections3040000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "commerce_wholesale_supplier_connection" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "kind" varchar(24) NOT NULL,
                "displayName" varchar(255) NOT NULL,
                "accountNumber" varchar(64),
                "credentials" jsonb NOT NULL DEFAULT '{}',
                "status" varchar(16) NOT NULL DEFAULT 'connected',
                "lastValidatedAt" TIMESTAMP WITH TIME ZONE,
                "lastError" text,
                "metadata" jsonb,
                "createdByUserId" varchar(21),
                CONSTRAINT "pk_commerce_wholesale_supplier_connection" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_commerce_supplier_project_kind"
            ON "commerce_wholesale_supplier_connection" ("projectId", "kind")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_commerce_supplier_project_kind_name"
            ON "commerce_wholesale_supplier_connection" ("projectId", "kind", "displayName")
        `)

        await queryRunner.query(`
            ALTER TABLE "product"
            ADD COLUMN IF NOT EXISTS "wholesaleSupplierConnectionId" varchar(21)
        `)
        await queryRunner.query(`
            ALTER TABLE "product"
            ADD COLUMN IF NOT EXISTS "wholesaleProductRef" varchar(128)
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_product_wholesale_supplier"
            ON "product" ("wholesaleSupplierConnectionId")
            WHERE "wholesaleSupplierConnectionId" IS NOT NULL
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "idx_product_wholesale_supplier"`)
        await queryRunner.query(`
            ALTER TABLE "product" DROP COLUMN IF EXISTS "wholesaleProductRef"
        `)
        await queryRunner.query(`
            ALTER TABLE "product" DROP COLUMN IF EXISTS "wholesaleSupplierConnectionId"
        `)
        await queryRunner.query(`DROP TABLE IF EXISTS "commerce_wholesale_supplier_connection"`)
    }
}

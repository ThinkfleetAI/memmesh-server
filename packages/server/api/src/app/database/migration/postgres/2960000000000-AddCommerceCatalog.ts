import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Commerce hub — catalog foundation (slice 1 of e-commerce hub project).
 *
 * Six tables that together form the canonical product catalog + the
 * substrate quotes/orders/Shopify-sync will build on in later slices:
 *
 *   - `product`            — top-level catalog row
 *   - `product_variant`    — per-SKU pricing/inventory for a product
 *   - `product_image`      — gallery + decoration metadata for a product/variant
 *   - `inventory_ledger`   — append-only stock-adjustment log (event-sourced)
 *   - `platform_link`      — per-(entity, external-platform) sync linkage
 *   - `customer_address`   — structured shipping/billing addresses keyed
 *                            to the existing CRM `customer` row
 *
 * Generic across verticals — product/variant/image/inventory primitives
 * carry no print-specific or vertical-specific concepts. Decoration
 * metadata is stored as JSONB on `product_image` so the decorator
 * editor can grow without further migrations.
 */
export class AddCommerceCatalog2960000000000 implements MigrationInterface {
    name = 'AddCommerceCatalog2960000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ── product ────────────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "product" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "name" varchar(255) NOT NULL,
                "description" text,
                "handle" varchar(255),
                "sku" varchar(128),
                "productType" varchar(16) NOT NULL DEFAULT 'physical',
                "status" varchar(16) NOT NULL DEFAULT 'draft',
                "basePriceCents" integer,
                "compareAtPriceCents" integer,
                "currency" varchar(3) NOT NULL DEFAULT 'USD',
                "inventoryMasterPlatform" varchar(24) NOT NULL DEFAULT 'growth_os',
                "trackInventory" boolean NOT NULL DEFAULT true,
                "weightGrams" integer,
                "vendor" varchar(255),
                "tags" jsonb NOT NULL DEFAULT '[]',
                "metadata" jsonb,
                CONSTRAINT "pk_product" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_product_platform_project"
            ON "product" ("platformId", "projectId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_product_project_status"
            ON "product" ("projectId", "status")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_product_project_type"
            ON "product" ("projectId", "productType")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_product_project_handle"
            ON "product" ("projectId", "handle")
            WHERE "handle" IS NOT NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_product_project_sku"
            ON "product" ("projectId", "sku")
            WHERE "sku" IS NOT NULL
        `)

        // ── product_variant ────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "product_variant" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "productId" varchar(21) NOT NULL,
                "sku" varchar(128) NOT NULL,
                "name" varchar(255) NOT NULL,
                "options" jsonb NOT NULL DEFAULT '{}',
                "priceCents" integer,
                "compareAtPriceCents" integer,
                "weightGrams" integer,
                "quantityOnHand" integer NOT NULL DEFAULT 0,
                "quantityCommitted" integer NOT NULL DEFAULT 0,
                "isDefault" boolean NOT NULL DEFAULT false,
                "imageId" varchar(21),
                "metadata" jsonb,
                CONSTRAINT "pk_product_variant" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_product_variant_product"
            ON "product_variant" ("productId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_product_variant_project"
            ON "product_variant" ("projectId")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_product_variant_project_sku"
            ON "product_variant" ("projectId", "sku")
        `)
        // Exactly one default variant per product. Partial unique index
        // means inserts for non-default variants don't conflict, while
        // accidental dual-defaults get rejected at the DB.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_product_variant_default"
            ON "product_variant" ("productId")
            WHERE "isDefault" = true
        `)

        // ── product_image ──────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "product_image" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "productId" varchar(21) NOT NULL,
                "variantId" varchar(21),
                "url" text NOT NULL,
                "altText" varchar(512),
                "sortOrder" integer NOT NULL DEFAULT 0,
                "imageKind" varchar(24) NOT NULL DEFAULT 'raw',
                "decorationAssets" jsonb,
                "metadata" jsonb,
                CONSTRAINT "pk_product_image" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_product_image_product_sort"
            ON "product_image" ("productId", "sortOrder")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_product_image_variant"
            ON "product_image" ("variantId")
            WHERE "variantId" IS NOT NULL
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_product_image_project_kind"
            ON "product_image" ("projectId", "imageKind")
        `)

        // ── inventory_ledger ───────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "inventory_ledger" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "productId" varchar(21) NOT NULL,
                "variantId" varchar(21) NOT NULL,
                "delta" integer NOT NULL,
                "reason" varchar(32) NOT NULL,
                "referenceType" varchar(32),
                "referenceId" varchar(21),
                "sourcePlatform" varchar(24) NOT NULL DEFAULT 'growth_os',
                "locationId" varchar(21),
                "note" text,
                "balanceAfter" integer NOT NULL,
                "createdByUserId" varchar(21),
                CONSTRAINT "pk_inventory_ledger" PRIMARY KEY ("id")
            )
        `)
        // Variant timeline — most common read pattern. ("show me the
        // last 50 ledger rows for this SKU"). Sorted descending by created
        // is implicit via reverse-walk on the btree.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_inventory_ledger_variant_created"
            ON "inventory_ledger" ("variantId", "created")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_inventory_ledger_product_created"
            ON "inventory_ledger" ("productId", "created")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_inventory_ledger_project_reason"
            ON "inventory_ledger" ("projectId", "reason")
        `)
        // Used to find all ledger rows tied to a specific order or
        // other reference entity (e.g., when reversing an allocation
        // on order cancellation).
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_inventory_ledger_reference"
            ON "inventory_ledger" ("referenceType", "referenceId")
            WHERE "referenceId" IS NOT NULL
        `)

        // ── platform_link ──────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "platform_link" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "entityKind" varchar(16) NOT NULL,
                "entityId" varchar(21) NOT NULL,
                "platform" varchar(24) NOT NULL,
                "externalId" varchar(255) NOT NULL,
                "externalHandle" varchar(255),
                "lastSyncedAt" TIMESTAMP WITH TIME ZONE,
                "lastPushedAt" TIMESTAMP WITH TIME ZONE,
                "lastPulledAt" TIMESTAMP WITH TIME ZONE,
                "syncState" varchar(16) NOT NULL DEFAULT 'in_sync',
                "syncError" text,
                "platformData" jsonb,
                CONSTRAINT "pk_platform_link" PRIMARY KEY ("id")
            )
        `)
        // Uniqueness: any (entity, platform) pair has at most one link.
        // Prevents dupe rows when two pushes race.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_platform_link_entity_platform"
            ON "platform_link" ("entityKind", "entityId", "platform")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_platform_link_project_platform"
            ON "platform_link" ("projectId", "platform")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_platform_link_project_state"
            ON "platform_link" ("projectId", "syncState")
        `)
        // Webhook ingest — given an external id from a platform webhook,
        // find the linked GO entity quickly.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_platform_link_external"
            ON "platform_link" ("platform", "externalId")
        `)

        // ── customer_address ───────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "customer_address" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "customerId" varchar(21) NOT NULL,
                "kind" varchar(16) NOT NULL DEFAULT 'shipping',
                "isDefault" boolean NOT NULL DEFAULT false,
                "recipientName" varchar(255) NOT NULL,
                "company" varchar(255),
                "line1" varchar(255) NOT NULL,
                "line2" varchar(255),
                "city" varchar(128) NOT NULL,
                "region" varchar(128),
                "postalCode" varchar(32),
                "country" varchar(2) NOT NULL,
                "phone" varchar(32),
                "notes" text,
                "metadata" jsonb,
                CONSTRAINT "pk_customer_address" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_customer_address_customer"
            ON "customer_address" ("customerId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_customer_address_project_customer"
            ON "customer_address" ("projectId", "customerId")
        `)
        // Per-kind default — partial unique so a customer can have one
        // default shipping AND one default billing without collision.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_customer_address_default"
            ON "customer_address" ("customerId", "kind")
            WHERE "isDefault" = true
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "customer_address"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "platform_link"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "inventory_ledger"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "product_image"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "product_variant"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "product"`)
    }
}

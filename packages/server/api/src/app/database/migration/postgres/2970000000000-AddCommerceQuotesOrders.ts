import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Commerce hub — quotes + orders (slice 2 of e-commerce hub project).
 *
 * Four tables building on slice 1's catalog:
 *
 *   - `quote`              — operator-built quote document
 *   - `quote_line_item`    — line items with denormalized snapshots
 *   - `order`              — created on quote-accept; holds the
 *                            customer's commitment + fulfillment state
 *   - `order_line_item`    — order lines (mirror of quote lines, frozen
 *                            at order-creation time)
 *
 * Why two parallel line-item tables instead of one shared:
 * orders carry per-line fulfillment state (`quantityFulfilled`) that
 * quotes don't, and the lifecycles diverge — once an order exists,
 * its line items are frozen for invoice/refund integrity, while a
 * draft quote's lines are freely editable. Sharing a table would
 * require a discriminator + nullable fulfillment columns on every
 * quote line, which is messier than two clean tables.
 */
export class AddCommerceQuotesOrders2970000000000 implements MigrationInterface {
    name = 'AddCommerceQuotesOrders2970000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ── quote ──────────────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "quote" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "quoteNumber" varchar(64) NOT NULL,
                "customerId" varchar(21) NOT NULL,
                "status" varchar(16) NOT NULL DEFAULT 'draft',
                "title" varchar(255),
                "notes" text,
                "terms" text,
                "subtotalCents" integer NOT NULL DEFAULT 0,
                "discountCents" integer NOT NULL DEFAULT 0,
                "taxCents" integer NOT NULL DEFAULT 0,
                "shippingCents" integer NOT NULL DEFAULT 0,
                "totalCents" integer NOT NULL DEFAULT 0,
                "currency" varchar(3) NOT NULL DEFAULT 'USD',
                "acceptanceToken" varchar(64) NOT NULL,
                "validUntil" TIMESTAMP WITH TIME ZONE,
                "shippingAddressId" varchar(21),
                "billingAddressId" varchar(21),
                "sentAt" TIMESTAMP WITH TIME ZONE,
                "acceptedAt" TIMESTAMP WITH TIME ZONE,
                "declinedAt" TIMESTAMP WITH TIME ZONE,
                "declineReason" text,
                "orderId" varchar(21),
                "createdByUserId" varchar(21),
                "metadata" jsonb,
                CONSTRAINT "pk_quote" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_quote_project_status"
            ON "quote" ("projectId", "status")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_quote_project_customer"
            ON "quote" ("projectId", "customerId")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_quote_project_number"
            ON "quote" ("projectId", "quoteNumber")
        `)
        // Acceptance token must be globally unique — the public URL is
        // not project-scoped, so collisions across projects would let
        // one customer accept another project's quote.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_quote_acceptance_token"
            ON "quote" ("acceptanceToken")
        `)
        // Sweep job lookup: which sent quotes have expired?
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_quote_due_expiry"
            ON "quote" ("validUntil")
            WHERE "validUntil" IS NOT NULL AND "status" = 'sent'
        `)

        // ── quote_line_item ────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "quote_line_item" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "quoteId" varchar(21) NOT NULL,
                "productId" varchar(21),
                "variantId" varchar(21),
                "sku" varchar(128),
                "name" varchar(255) NOT NULL,
                "description" text,
                "quantity" integer NOT NULL DEFAULT 1,
                "unitPriceCents" integer NOT NULL DEFAULT 0,
                "lineSubtotalCents" integer NOT NULL DEFAULT 0,
                "sortOrder" integer NOT NULL DEFAULT 0,
                "imageUrl" text,
                "metadata" jsonb,
                CONSTRAINT "pk_quote_line_item" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_quote_line_quote_sort"
            ON "quote_line_item" ("quoteId", "sortOrder")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_quote_line_project"
            ON "quote_line_item" ("projectId")
        `)

        // ── order ──────────────────────────────────────────────────
        // Note: `order` is a SQL reserved word. PostgreSQL allows it as
        // a quoted identifier and TypeORM quotes consistently, but we
        // could rename to `commerce_order` if clashes appear. Keeping
        // `order` for now since it matches the entity schema name.
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "order" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "orderNumber" varchar(64) NOT NULL,
                "customerId" varchar(21) NOT NULL,
                "status" varchar(24) NOT NULL DEFAULT 'open',
                "source" varchar(24) NOT NULL DEFAULT 'direct',
                "quoteId" varchar(21),
                "subtotalCents" integer NOT NULL DEFAULT 0,
                "discountCents" integer NOT NULL DEFAULT 0,
                "taxCents" integer NOT NULL DEFAULT 0,
                "shippingCents" integer NOT NULL DEFAULT 0,
                "totalCents" integer NOT NULL DEFAULT 0,
                "currency" varchar(3) NOT NULL DEFAULT 'USD',
                "shippingAddressId" varchar(21),
                "billingAddressId" varchar(21),
                "customerNote" text,
                "paidAt" TIMESTAMP WITH TIME ZONE,
                "fulfilledAt" TIMESTAMP WITH TIME ZONE,
                "shippedAt" TIMESTAMP WITH TIME ZONE,
                "deliveredAt" TIMESTAMP WITH TIME ZONE,
                "cancelledAt" TIMESTAMP WITH TIME ZONE,
                "refundedAt" TIMESTAMP WITH TIME ZONE,
                "cancellationReason" text,
                "carrier" varchar(64),
                "trackingNumber" varchar(128),
                "trackingUrl" text,
                "metadata" jsonb,
                CONSTRAINT "pk_order" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_order_project_status"
            ON "order" ("projectId", "status")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_order_project_customer"
            ON "order" ("projectId", "customerId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_order_project_source"
            ON "order" ("projectId", "source")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_order_project_number"
            ON "order" ("projectId", "orderNumber")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_order_quote"
            ON "order" ("quoteId")
            WHERE "quoteId" IS NOT NULL
        `)

        // ── order_line_item ────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "order_line_item" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "orderId" varchar(21) NOT NULL,
                "productId" varchar(21),
                "variantId" varchar(21),
                "sku" varchar(128),
                "name" varchar(255) NOT NULL,
                "description" text,
                "quantity" integer NOT NULL DEFAULT 1,
                "unitPriceCents" integer NOT NULL DEFAULT 0,
                "lineSubtotalCents" integer NOT NULL DEFAULT 0,
                "sortOrder" integer NOT NULL DEFAULT 0,
                "imageUrl" text,
                "quantityFulfilled" integer NOT NULL DEFAULT 0,
                "metadata" jsonb,
                CONSTRAINT "pk_order_line_item" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_order_line_order_sort"
            ON "order_line_item" ("orderId", "sortOrder")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_order_line_project"
            ON "order_line_item" ("projectId")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "order_line_item"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "order"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "quote_line_item"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "quote"`)
    }
}

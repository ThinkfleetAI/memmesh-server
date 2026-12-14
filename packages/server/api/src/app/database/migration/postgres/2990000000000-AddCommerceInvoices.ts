import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Commerce hub — invoices + payments (slice 3.5).
 *
 * Adds two tables for in-platform invoicing:
 *
 *   - `invoice`           — operator-billable document keyed to an Order
 *   - `invoice_payment`   — append-only log of payments recorded against
 *                           an invoice (deposits / partial payments /
 *                           full payment)
 *
 * Why a separate Invoice + Payment pair on top of Order:
 * an order can be paid in multiple installments (deposit + final), via
 * different methods, on different dates. Recording payments on the
 * Order itself would force a single paidAt timestamp. The Invoice
 * + Payment split gives operators per-payment audit trails AND
 * supports milestone billing for big print jobs without schema changes.
 *
 * Customer-facing acceptance is gated by `paymentToken` (64-char hex,
 * globally unique, rotated on send) — same pattern as Quote acceptance.
 */
export class AddCommerceInvoices2990000000000 implements MigrationInterface {
    name = 'AddCommerceInvoices2990000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // ── invoice ────────────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "invoice" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "invoiceNumber" varchar(64) NOT NULL,
                "orderId" varchar(21) NOT NULL,
                "customerId" varchar(21) NOT NULL,
                "status" varchar(24) NOT NULL DEFAULT 'draft',
                "subtotalCents" integer NOT NULL DEFAULT 0,
                "discountCents" integer NOT NULL DEFAULT 0,
                "taxCents" integer NOT NULL DEFAULT 0,
                "shippingCents" integer NOT NULL DEFAULT 0,
                "totalCents" integer NOT NULL DEFAULT 0,
                "amountPaidCents" integer NOT NULL DEFAULT 0,
                "amountDueCents" integer NOT NULL DEFAULT 0,
                "currency" varchar(3) NOT NULL DEFAULT 'USD',
                "paymentToken" varchar(64) NOT NULL,
                "dueDate" TIMESTAMP WITH TIME ZONE,
                "title" varchar(255),
                "notes" text,
                "paymentInstructions" text,
                "sentAt" TIMESTAMP WITH TIME ZONE,
                "paidAt" TIMESTAMP WITH TIME ZONE,
                "voidedAt" TIMESTAMP WITH TIME ZONE,
                "createdByUserId" varchar(21),
                "metadata" jsonb,
                CONSTRAINT "pk_invoice" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_invoice_project_status"
            ON "invoice" ("projectId", "status")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_invoice_project_customer"
            ON "invoice" ("projectId", "customerId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_invoice_project_order"
            ON "invoice" ("projectId", "orderId")
        `)
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_invoice_project_number"
            ON "invoice" ("projectId", "invoiceNumber")
        `)
        // Payment token must be globally unique — public URL doesn't carry
        // a project id, so cross-project collisions would let one
        // customer pay another project's invoice.
        await queryRunner.query(`
            CREATE UNIQUE INDEX IF NOT EXISTS "idx_invoice_payment_token"
            ON "invoice" ("paymentToken")
        `)
        // Sweep job for OVERDUE auto-flip — partial index keeps it tiny.
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_invoice_due"
            ON "invoice" ("dueDate")
            WHERE "dueDate" IS NOT NULL AND "status" IN ('sent', 'partially_paid')
        `)

        // ── invoice_payment ────────────────────────────────────────
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "invoice_payment" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "invoiceId" varchar(21) NOT NULL,
                "amountCents" integer NOT NULL,
                "method" varchar(16) NOT NULL,
                "receivedAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "note" text,
                "createdByUserId" varchar(21),
                "metadata" jsonb,
                CONSTRAINT "pk_invoice_payment" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_invoice_payment_invoice"
            ON "invoice_payment" ("invoiceId")
        `)
        await queryRunner.query(`
            CREATE INDEX IF NOT EXISTS "idx_invoice_payment_project_received"
            ON "invoice_payment" ("projectId", "receivedAt")
        `)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "invoice_payment"`)
        await queryRunner.query(`DROP TABLE IF EXISTS "invoice"`)
    }
}

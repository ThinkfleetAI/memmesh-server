import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Receipt OCR + categorization.
 *
 * One table — expense_receipt — covers MMS-captured + uploaded + emailed
 * receipts. Status drives the operator inbox:
 *   pending → processing → needs_review → approved → exported
 *
 * imageUrl is the original (Twilio media URL or our own upload). lineItems
 * + metadata are jsonb so we can iterate freely without further migrations.
 *
 * Indexed by (projectId, status) so the inbox sort is cheap, and by
 * (projectId, transactionDate) for date-range exports.
 */
export class AddExpenseReceipts2730000000000 implements MigrationInterface {
    name = 'AddExpenseReceipts2730000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "expense_receipt" (
                "id" varchar(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "customerId" varchar(21),
                "submittedByUserId" varchar(21),
                "source" varchar(16) NOT NULL DEFAULT 'upload',
                "submitterPhone" varchar(32),

                "imageUrl" varchar(2048) NOT NULL,
                "thumbnailUrl" varchar(2048),
                "contentType" varchar(64),

                "status" varchar(16) NOT NULL DEFAULT 'pending',

                "vendor" varchar(255),
                "vendorAddress" varchar(500),
                "transactionDate" TIMESTAMP WITH TIME ZONE,
                "totalAmount" numeric(14,2),
                "taxAmount" numeric(14,2),
                "tipAmount" numeric(14,2),
                "currency" varchar(8),
                "paymentMethod" varchar(64),
                "last4" varchar(8),
                "lineItems" jsonb,

                "category" varchar(40),
                "categoryConfidence" numeric(4,3),
                "businessPurpose" text,
                "notes" text,

                "approvedAt" TIMESTAMP WITH TIME ZONE,
                "approvedByUserId" varchar(21),
                "rejectedAt" TIMESTAMP WITH TIME ZONE,
                "exportedAt" TIMESTAMP WITH TIME ZONE,
                "exportedTo" varchar(64),
                "exportedRef" varchar(255),

                "errorMessage" text,
                "metadata" jsonb,

                CONSTRAINT "pk_expense_receipt" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_expense_receipt_project" ON "expense_receipt" ("projectId")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_expense_receipt_project_status" ON "expense_receipt" ("projectId", "status")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_expense_receipt_project_date" ON "expense_receipt" ("projectId", "transactionDate")`)
        await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_expense_receipt_customer" ON "expense_receipt" ("customerId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE IF EXISTS "expense_receipt"`)
    }
}

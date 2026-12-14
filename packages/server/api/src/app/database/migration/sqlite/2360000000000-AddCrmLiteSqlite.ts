import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddCrmLiteSqlite2360000000000 implements MigrationInterface {
    name = 'AddCrmLiteSqlite2360000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "customer" (
                "id" varchar(21) NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "locationId" varchar(21),
                "displayName" varchar(255) NOT NULL,
                "firstName" varchar(128),
                "lastName" varchar(128),
                "email" varchar(320),
                "phone" varchar(32),
                "externalId" varchar(255),
                "tags" text NOT NULL DEFAULT '[]',
                "lifecycleStage" varchar(32) NOT NULL DEFAULT 'lead',
                "source" varchar(32) NOT NULL DEFAULT 'manual',
                "firstSeenAt" datetime,
                "lastInteractionAt" datetime,
                "lastAppointmentAt" datetime,
                "notes" text,
                "metadata" text,
                PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_customer_platform_project" ON "customer" ("platformId","projectId")`)
        await queryRunner.query(`CREATE INDEX "idx_customer_project_lifecycle" ON "customer" ("projectId","lifecycleStage")`)
        await queryRunner.query(`CREATE INDEX "idx_customer_project_location" ON "customer" ("projectId","locationId")`)
        await queryRunner.query(`CREATE INDEX "idx_customer_project_email" ON "customer" ("projectId","email")`)
        await queryRunner.query(`CREATE INDEX "idx_customer_project_phone" ON "customer" ("projectId","phone")`)
        await queryRunner.query(`CREATE INDEX "idx_customer_project_external_id" ON "customer" ("projectId","externalId")`)
        await queryRunner.query(`CREATE INDEX "idx_customer_project_last_interaction" ON "customer" ("projectId","lastInteractionAt")`)

        await queryRunner.query(`
            CREATE TABLE "contact_point" (
                "id" varchar(21) NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "customerId" varchar(21) NOT NULL,
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "type" varchar(32) NOT NULL,
                "value" varchar(512) NOT NULL,
                "isPrimary" boolean NOT NULL DEFAULT 0,
                "isVerified" boolean NOT NULL DEFAULT 0,
                "consentStatus" varchar(32) NOT NULL DEFAULT 'unknown',
                "consentGrantedAt" datetime,
                "consentRevokedAt" datetime,
                "optOutKeyword" varchar(64),
                PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_contact_point_customer" ON "contact_point" ("customerId")`)
        await queryRunner.query(`CREATE INDEX "idx_contact_point_project_type_value" ON "contact_point" ("projectId","type","value")`)
        await queryRunner.query(`CREATE INDEX "idx_contact_point_consent" ON "contact_point" ("projectId","consentStatus")`)

        await queryRunner.query(`
            CREATE TABLE "interaction" (
                "id" varchar(21) NOT NULL,
                "created" datetime NOT NULL DEFAULT (datetime('now')),
                "updated" datetime NOT NULL DEFAULT (datetime('now')),
                "platformId" varchar(21) NOT NULL,
                "projectId" varchar(21) NOT NULL,
                "locationId" varchar(21),
                "customerId" varchar(21) NOT NULL,
                "contactPointId" varchar(21),
                "type" varchar(48) NOT NULL,
                "direction" varchar(16) NOT NULL,
                "occurredAt" datetime NOT NULL,
                "durationSeconds" integer,
                "summary" text,
                "sentiment" varchar(16) NOT NULL DEFAULT 'unknown',
                "chatbotId" varchar(21),
                "agentName" varchar(128),
                "relatedEntityType" varchar(32),
                "relatedEntityId" varchar(64),
                "metadata" text,
                PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_interaction_customer_occurred_at" ON "interaction" ("customerId","occurredAt")`)
        await queryRunner.query(`CREATE INDEX "idx_interaction_project_occurred_at" ON "interaction" ("projectId","occurredAt")`)
        await queryRunner.query(`CREATE INDEX "idx_interaction_project_type" ON "interaction" ("projectId","type")`)
        await queryRunner.query(`CREATE INDEX "idx_interaction_related_entity" ON "interaction" ("relatedEntityType","relatedEntityId")`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "idx_interaction_related_entity"`)
        await queryRunner.query(`DROP INDEX "idx_interaction_project_type"`)
        await queryRunner.query(`DROP INDEX "idx_interaction_project_occurred_at"`)
        await queryRunner.query(`DROP INDEX "idx_interaction_customer_occurred_at"`)
        await queryRunner.query(`DROP TABLE "interaction"`)

        await queryRunner.query(`DROP INDEX "idx_contact_point_consent"`)
        await queryRunner.query(`DROP INDEX "idx_contact_point_project_type_value"`)
        await queryRunner.query(`DROP INDEX "idx_contact_point_customer"`)
        await queryRunner.query(`DROP TABLE "contact_point"`)

        await queryRunner.query(`DROP INDEX "idx_customer_project_last_interaction"`)
        await queryRunner.query(`DROP INDEX "idx_customer_project_external_id"`)
        await queryRunner.query(`DROP INDEX "idx_customer_project_phone"`)
        await queryRunner.query(`DROP INDEX "idx_customer_project_email"`)
        await queryRunner.query(`DROP INDEX "idx_customer_project_location"`)
        await queryRunner.query(`DROP INDEX "idx_customer_project_lifecycle"`)
        await queryRunner.query(`DROP INDEX "idx_customer_platform_project"`)
        await queryRunner.query(`DROP TABLE "customer"`)
    }
}

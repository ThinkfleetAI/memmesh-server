import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddCrmLite2360000000000 implements MigrationInterface {
    name = 'AddCrmLite2360000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "customer" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "locationId" character varying(21),
                "displayName" character varying(255) NOT NULL,
                "firstName" character varying(128),
                "lastName" character varying(128),
                "email" character varying(320),
                "phone" character varying(32),
                "externalId" character varying(255),
                "tags" jsonb NOT NULL DEFAULT '[]',
                "lifecycleStage" character varying(32) NOT NULL DEFAULT 'lead',
                "source" character varying(32) NOT NULL DEFAULT 'manual',
                "firstSeenAt" TIMESTAMP WITH TIME ZONE,
                "lastInteractionAt" TIMESTAMP WITH TIME ZONE,
                "lastAppointmentAt" TIMESTAMP WITH TIME ZONE,
                "notes" text,
                "metadata" jsonb,
                CONSTRAINT "PK_customer" PRIMARY KEY ("id")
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
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "customerId" character varying(21) NOT NULL,
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "type" character varying(32) NOT NULL,
                "value" character varying(512) NOT NULL,
                "isPrimary" boolean NOT NULL DEFAULT false,
                "isVerified" boolean NOT NULL DEFAULT false,
                "consentStatus" character varying(32) NOT NULL DEFAULT 'unknown',
                "consentGrantedAt" TIMESTAMP WITH TIME ZONE,
                "consentRevokedAt" TIMESTAMP WITH TIME ZONE,
                "optOutKeyword" character varying(64),
                CONSTRAINT "PK_contact_point" PRIMARY KEY ("id")
            )
        `)
        await queryRunner.query(`CREATE INDEX "idx_contact_point_customer" ON "contact_point" ("customerId")`)
        await queryRunner.query(`CREATE INDEX "idx_contact_point_project_type_value" ON "contact_point" ("projectId","type","value")`)
        await queryRunner.query(`CREATE INDEX "idx_contact_point_consent" ON "contact_point" ("projectId","consentStatus")`)

        await queryRunner.query(`
            CREATE TABLE "interaction" (
                "id" character varying(21) NOT NULL,
                "created" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "platformId" character varying(21) NOT NULL,
                "projectId" character varying(21) NOT NULL,
                "locationId" character varying(21),
                "customerId" character varying(21) NOT NULL,
                "contactPointId" character varying(21),
                "type" character varying(48) NOT NULL,
                "direction" character varying(16) NOT NULL,
                "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
                "durationSeconds" integer,
                "summary" text,
                "sentiment" character varying(16) NOT NULL DEFAULT 'unknown',
                "chatbotId" character varying(21),
                "agentName" character varying(128),
                "relatedEntityType" character varying(32),
                "relatedEntityId" character varying(64),
                "metadata" jsonb,
                CONSTRAINT "PK_interaction" PRIMARY KEY ("id")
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

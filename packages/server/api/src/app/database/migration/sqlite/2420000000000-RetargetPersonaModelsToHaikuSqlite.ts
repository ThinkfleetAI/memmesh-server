import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * SQLite twin of RetargetPersonaModelsToHaiku. Same rationale — flips
 * system personas (coordinator/assistant/writer roles) to Haiku 4.5 and
 * drags auto-spawned chatbots along so existing orgs stop burning Sonnet.
 */
const HAIKU_PERSONA_NAMES = [
    'General Assistant',
    'Accountant',
    'Fitness Coach',
    'Content Writer',
    'Project Manager',
    'UI/UX Designer',
    'Tutor / Educator',
    'Customer Support',
    'Marketing Strategist',
    'Executive Assistant',
    'Real Estate Agent',
    'Property Manager',
    'Mortgage Specialist',
    'Real Estate Appraiser',
    'Insurance Agent',
    'Claims Adjuster',
    'Insurance Customer Service',
    'Meeting Assistant',
    'Sales Development Rep',
    'Technical Recruiter',
    'Review Manager',
    'Reactivation Specialist',
    'Quote Builder',
    'Production Coordinator',
]

export class RetargetPersonaModelsToHaikuSqlite2420000000000 implements MigrationInterface {
    name = 'RetargetPersonaModelsToHaikuSqlite2420000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        const placeholders = HAIKU_PERSONA_NAMES.map(() => '?').join(', ')

        await queryRunner.query(
            `UPDATE "persona"
             SET "defaultModelId" = 'claude-haiku-4-5',
                 "defaultAiProvider" = 'anthropic'
             WHERE "isSystem" = 1
               AND "defaultModelId" = 'claude-sonnet-4-5'
               AND "name" IN (${placeholders})`,
            HAIKU_PERSONA_NAMES,
        )

        await queryRunner.query(
            `UPDATE "chatbot"
             SET "modelName" = 'claude-haiku-4-5',
                 "aiProvider" = 'anthropic'
             WHERE "modelName" = 'claude-sonnet-4-5'
               AND "personaId" IN (
                   SELECT "id" FROM "persona"
                   WHERE "isSystem" = 1
                     AND "defaultModelId" = 'claude-haiku-4-5'
               )`,
        )
    }

    public async down(): Promise<void> {
        // No rollback.
    }
}

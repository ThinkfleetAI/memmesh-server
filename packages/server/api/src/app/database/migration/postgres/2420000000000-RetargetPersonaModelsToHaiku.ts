import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Flips system personas that were hardcoded to claude-sonnet-4-5 to
 * claude-haiku-4-5 for coordinator/assistant/writer roles. Also drags
 * along every auto-spawned chatbot that was created from those personas
 * so the autonomous loop picks up the cheaper model on the next wakeup
 * instead of waiting for a fresh agent spawn.
 *
 * Rationale: 2026-04-21 cost incident — org chart with 12 positions
 * burned ~$200/15min on Sonnet for work (meeting notes, routine
 * coordination, SDR follow-ups) that Haiku handles fine at ~10x less.
 *
 * Kept on Sonnet: Software Developer, QA/DevOps/Security Engineer,
 * Solutions Architect, Data/Research Analyst, Legal Advisor, Contract
 * Reviewer, Corporate Counsel, Immigration Advisor, Estate Planner,
 * Litigation Support, Medical Advisor, Real Estate Investor, Commercial
 * RE Broker, Underwriter, Risk Manager, Insurance Compliance Officer.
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

export class RetargetPersonaModelsToHaiku2420000000000 implements MigrationInterface {
    name = 'RetargetPersonaModelsToHaiku2420000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // 1. Flip the persona defaults on disk.
        await queryRunner.query(
            `UPDATE "persona"
             SET "defaultModelId" = 'claude-haiku-4-5',
                 "defaultAiProvider" = 'anthropic'
             WHERE "isSystem" = true
               AND "defaultModelId" = 'claude-sonnet-4-5'
               AND "name" = ANY($1::text[])`,
            [HAIKU_PERSONA_NAMES],
        )

        // 2. Migrate every chatbot that was auto-spawned from one of those
        //    personas (personaId set, current model still Sonnet). Leaves
        //    user-customized agents on whatever the user explicitly picked.
        await queryRunner.query(
            `UPDATE "chatbot" c
             SET "modelName" = p."defaultModelId",
                 "aiProvider" = p."defaultAiProvider"
             FROM "persona" p
             WHERE c."personaId" = p."id"
               AND p."isSystem" = true
               AND p."defaultModelId" = 'claude-haiku-4-5'
               AND c."modelName" = 'claude-sonnet-4-5'`,
        )
    }

    public async down(): Promise<void> {
        // No rollback. Reverting model choices would restore the cost
        // incident; if someone wants Sonnet back they can pick it
        // explicitly in the persona or agent settings.
    }
}

import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * Bump chatbot rows pinned to deprecated Claude model ids to the
 * current LiteLLM aliases.
 *
 * Anthropic is retiring Claude Sonnet 4 (`claude-sonnet-4-20250514`)
 * on 2026-06-15, plus the older 3.5 family. Chatbots saved with these
 * exact dated upstream ids would start failing on that date.
 *
 * The fix: rewrite their `modelName` to the matching LiteLLM alias
 * (`claude-sonnet-4-5`, `claude-haiku-4-5`) which proxies forward to
 * the current Claude family — see deploy/k8s/flobyte/configmap-litellm.yaml.
 *
 * Per-row mapping:
 *   claude-sonnet-4-20250514     → claude-sonnet-4-5
 *   claude-haiku-4-20250414      → claude-haiku-4-5
 *   claude-3-5-sonnet-20241022   → claude-sonnet-4-5  (3.5 also EOL'd long ago)
 *   claude-3-5-haiku-20241022    → claude-haiku-4-5
 *
 * Idempotent: UPDATE-WHERE filters mean a re-run is a no-op.
 */
export class BumpDeprecatedClaudeModels3290000000000 implements MigrationInterface {
    name = 'BumpDeprecatedClaudeModels3290000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            UPDATE "chatbot"
            SET "modelName" = 'claude-sonnet-4-5'
            WHERE "modelName" IN ('claude-sonnet-4-20250514', 'claude-3-5-sonnet-20241022')
        `)
        await queryRunner.query(`
            UPDATE "chatbot"
            SET "modelName" = 'claude-haiku-4-5'
            WHERE "modelName" IN ('claude-haiku-4-20250414', 'claude-3-5-haiku-20241022')
        `)
    }

    public async down(): Promise<void> {
        // No-op: the dated upstream ids can't be auto-reconstructed
        // (multiple deprecated ids map to a single forward alias). If
        // a rollback is needed, operators must restore from a DB backup.
    }
}

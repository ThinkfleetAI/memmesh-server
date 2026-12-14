import { MigrationInterface, QueryRunner, Table, TableColumn, TableIndex } from 'typeorm'

export class AddGptBuilder1860000000000 implements MigrationInterface {
    name = 'AddGptBuilder1860000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // Add GPT columns to chatbot table
        await queryRunner.addColumns('chatbot', [
            new TableColumn({ name: 'slug', type: 'varchar', isNullable: true }),
            new TableColumn({ name: 'templateId', type: 'varchar', isNullable: true }),
            new TableColumn({ name: 'isPublishedGpt', type: 'boolean', default: false }),
            new TableColumn({ name: 'embedSettings', type: 'jsonb', isNullable: true }),
        ])

        // Unique index on slug (partial — only non-null slugs)
        await queryRunner.createIndex('chatbot', new TableIndex({
            name: 'idx_chatbot_slug_unique',
            columnNames: ['slug'],
            isUnique: true,
            where: '"slug" IS NOT NULL',
        }))

        // Create gpt_template table
        await queryRunner.createTable(new Table({
            name: 'gpt_template',
            columns: [
                { name: 'id', type: 'varchar', length: '21', isPrimary: true },
                { name: 'created', type: 'timestamp with time zone', default: 'now()' },
                { name: 'updated', type: 'timestamp with time zone', default: 'now()' },
                { name: 'platformId', type: 'varchar', isNullable: true },
                { name: 'projectId', type: 'varchar', isNullable: true },
                { name: 'name', type: 'varchar' },
                { name: 'description', type: 'text' },
                { name: 'icon', type: 'varchar' },
                { name: 'category', type: 'varchar' },
                { name: 'personaId', type: 'varchar', isNullable: true },
                { name: 'systemPrompt', type: 'text' },
                { name: 'aiProvider', type: 'varchar' },
                { name: 'modelName', type: 'varchar' },
                { name: 'temperature', type: 'float', default: 0.7 },
                { name: 'maxTokens', type: 'int', default: 4096 },
                { name: 'suggestedToolTypes', type: 'jsonb', default: "'[]'" },
                { name: 'suggestedKnowledgeBasePrompt', type: 'text', isNullable: true },
                { name: 'appearance', type: 'jsonb', isNullable: true },
                { name: 'greeting', type: 'text', isNullable: true },
                { name: 'isSystem', type: 'boolean', default: false },
                { name: 'sortOrder', type: 'int', default: 100 },
            ],
        }), true)

        await queryRunner.createIndex('gpt_template', new TableIndex({
            name: 'idx_gpt_template_platform',
            columnNames: ['platformId'],
        }))
        await queryRunner.createIndex('gpt_template', new TableIndex({
            name: 'idx_gpt_template_project',
            columnNames: ['projectId'],
        }))
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.dropIndex('gpt_template', 'idx_gpt_template_project')
        await queryRunner.dropIndex('gpt_template', 'idx_gpt_template_platform')
        await queryRunner.dropTable('gpt_template')
        await queryRunner.dropIndex('chatbot', 'idx_chatbot_slug_unique')
        await queryRunner.dropColumns('chatbot', ['slug', 'templateId', 'isPublishedGpt', 'embedSettings'])
    }
}

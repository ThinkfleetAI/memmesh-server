import { MigrationInterface, QueryRunner } from 'typeorm'

export class AddChannelAppConnectionId1809000000000 implements MigrationInterface {
    name = 'AddChannelAppConnectionId1809000000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "clawdbot_channel" ADD COLUMN "appConnectionId" varchar`)
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "clawdbot_channel" DROP COLUMN "appConnectionId"`)
    }
}

import { MigrationInterface, QueryRunner } from 'typeorm'

/**
 * No-op on SQLite. The SQLite counterparts of PRs #579/#588/#589
 * never installed FK constraints in the first place (SQLite FK
 * enforcement is off by default in this codebase), so there's nothing
 * to ALTER.
 *
 * This file exists only to keep the postgres/sqlite migration lists
 * in sync by timestamp — migrations are keyed by name, and a missing
 * SQLite entry would otherwise drift the two databases.
 */
export class CascadeDeleteOnLocationScopedFksSqlite2400000000000 implements MigrationInterface {
    name = 'CascadeDeleteOnLocationScopedFksSqlite2400000000000'

    public async up(_queryRunner: QueryRunner): Promise<void> {
        // no-op
    }

    public async down(_queryRunner: QueryRunner): Promise<void> {
        // no-op
    }
}

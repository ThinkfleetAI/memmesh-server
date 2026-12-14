/**
 * Compatibility schemas for database tables that were created by
 * historical Activepieces Enterprise Edition migrations. FloByte
 * has its own replacement entities (flobyte_api_key, etc.) — these
 * stubs exist only so TypeORM recognises the tables and does not
 * attempt to drop them during synchronisation.
 *
 * DO NOT use these entities for new application code.
 */

import { EntitySchema } from 'typeorm'
import { ApiKey, ApplicationEvent, KeyAlgorithm, Platform, SigningKey } from '@activepieces/shared'
import { ApIdSchema, BaseColumnSchemaPart } from './database-common'

/* ------------------------------------------------------------------ */
/*  api_key  (superseded by flobyte_api_key)                          */
/* ------------------------------------------------------------------ */

type LegacyApiKeyRow = ApiKey & { platform: Platform }

export const ApiKeyEntity = new EntitySchema<LegacyApiKeyRow>({
    name: 'api_key',
    columns: {
        ...BaseColumnSchemaPart,
        displayName: { type: String, nullable: false },
        platformId: { ...ApIdSchema, nullable: false },
        hashedValue: { type: String, nullable: false },
        truncatedValue: { type: String, nullable: false },
        lastUsedAt: { type: String, nullable: true },
    },
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'platformId',
                referencedColumnName: 'id',
                foreignKeyConstraintName: 'fk_api_key_platform_id',
            },
        },
    },
})

/* ------------------------------------------------------------------ */
/*  signing_key  (superseded by flobyte_signing_key)                  */
/* ------------------------------------------------------------------ */

type LegacySigningKeyRow = SigningKey & { platform: Platform }

export const SigningKeyEntity = new EntitySchema<LegacySigningKeyRow>({
    name: 'signing_key',
    columns: {
        ...BaseColumnSchemaPart,
        displayName: { type: String, nullable: false },
        platformId: { ...ApIdSchema, nullable: false },
        publicKey: { type: String, nullable: false },
        algorithm: { type: String, enum: KeyAlgorithm, nullable: false },
    },
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            onDelete: 'RESTRICT',
            onUpdate: 'RESTRICT',
            joinColumn: {
                name: 'platformId',
                referencedColumnName: 'id',
                foreignKeyConstraintName: 'fk_signing_key_platform_id',
            },
        },
    },
})

/* ------------------------------------------------------------------ */
/*  audit_event  (superseded by flobyte_audit_event)                  */
/* ------------------------------------------------------------------ */

type LegacyAuditRow = ApplicationEvent & { platform: Platform }

export const AuditEventEntity = new EntitySchema<LegacyAuditRow>({
    name: 'audit_event',
    columns: {
        ...BaseColumnSchemaPart,
        platformId: { type: String },
        projectId: { type: String, nullable: true },
        userId: { type: String, nullable: true },
        userEmail: { type: String, nullable: true },
        action: { type: String },
        projectDisplayName: { type: String, nullable: true },
        data: { type: 'jsonb' },
        ip: { type: String, nullable: true },
    },
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'platformId',
                referencedColumnName: 'id',
            },
        },
    },
    indices: [
        {
            name: 'audit_event_platform_id_project_id_user_id_action_idx',
            columns: ['platformId', 'projectId', 'userId', 'action'],
        },
        {
            name: 'audit_event_platform_id_user_id_action_idx',
            columns: ['platformId', 'userId', 'action'],
        },
        {
            name: 'audit_event_platform_id_action_idx',
            columns: ['platformId', 'action'],
        },
    ],
})

/* ------------------------------------------------------------------ */
/*  custom_domain  (superseded by flobyte_custom_domain)              */
/* ------------------------------------------------------------------ */

type LegacyCustomDomainRow = {
    id: string
    created: string
    updated: string
    domain: string
    platformId: string
    status: string
    platform: Platform
}

export const CustomDomainEntity = new EntitySchema<LegacyCustomDomainRow>({
    name: 'custom_domain',
    columns: {
        ...BaseColumnSchemaPart,
        domain: { type: String, nullable: false },
        platformId: { ...ApIdSchema, nullable: false },
        status: { type: String, nullable: false },
    },
    relations: {
        platform: {
            type: 'many-to-one',
            target: 'platform',
            cascade: true,
            onDelete: 'CASCADE',
            joinColumn: {
                name: 'platformId',
                foreignKeyConstraintName: 'fk_custom_domain_platform_id',
            },
        },
    },
    indices: [
        {
            name: 'idx_custom_domain_platform_id',
            columns: ['platformId'],
        },
    ],
})

/* ------------------------------------------------------------------ */
/*  appsumo  (legacy cloud marketplace integration)                   */
/* ------------------------------------------------------------------ */

export type AppSumoPlan = {
    plan_id: string
    uuid: string
    activation_email: string
}

export const AppSumoEntity = new EntitySchema<AppSumoPlan>({
    name: 'appsumo',
    columns: {
        uuid: { type: String, primary: true },
        plan_id: { type: String },
        activation_email: { type: String },
    },
})

/* ------------------------------------------------------------------ */
/*  connection_key  (legacy cloud entity)                             */
/* ------------------------------------------------------------------ */

type LegacyConnectionKeyRow = {
    id: string
    created: string
    updated: string
    projectId: string
    settings: unknown
    project: unknown
}

export const ConnectionKeyEntity = new EntitySchema<LegacyConnectionKeyRow>({
    name: 'connection_key',
    columns: {
        ...BaseColumnSchemaPart,
        projectId: ApIdSchema,
        settings: { type: 'jsonb' },
    },
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: true,
            inverseSide: 'connectionKeys',
        },
    },
    indices: [
        {
            name: 'idx_connection_key_project_id',
            columns: ['projectId'],
            unique: false,
        },
    ],
})

/* ------------------------------------------------------------------ */
/*  app_credential  (legacy cloud entity)                             */
/* ------------------------------------------------------------------ */

type LegacyAppCredentialRow = {
    id: string
    created: string
    updated: string
    appName: string
    projectId: string
    settings: unknown
    project: unknown
}

export const AppCredentialEntity = new EntitySchema<LegacyAppCredentialRow>({
    name: 'app_credential',
    columns: {
        ...BaseColumnSchemaPart,
        appName: { type: String },
        projectId: ApIdSchema,
        settings: { type: 'jsonb' },
    },
    relations: {
        project: {
            type: 'many-to-one',
            target: 'project',
            onDelete: 'CASCADE',
            joinColumn: true,
            inverseSide: 'appCredentials',
        },
    },
})

import { AppSystemProp, DatabaseType } from '@activepieces/server-shared'
import { isNil } from '@activepieces/shared'
import { DataSource, EntitySchema } from 'typeorm'

import { AIProviderEntity } from '../ai/ai-provider-entity'
import { OtpEntity } from '../authentication/otp/otp-entity'
import { UserIdentityEntity } from '../authentication/user-identity/user-identity-entity'

import { AgentChatIdentityEntity } from '../chatbot/agent-identity/agent-chat-identity-entity'
import { AgentChatIdentityLinkEntity } from '../chatbot/agent-identity/agent-chat-identity-link-entity'
import { AgentContactEntity } from '../chatbot/agent-contact/agent-contact-entity'
import { AgentContactEventEntity } from '../chatbot/agent-contact/agent-contact-event-entity'
import { AgentMemoryBlockEntity } from '../chatbot/agent-memory/agent-memory-block-entity'
import { AgentMemoryFeedbackEntity } from '../chatbot/agent-memory/agent-memory-feedback-entity'
import { AgentMemoryItemEntity } from '../chatbot/agent-memory/agent-memory-item-entity'
import { AgentUserProfileEntity } from '../chatbot/agent-memory/agent-user-profile-entity'
import { MemoryAuditEventEntity } from '../chatbot/agent-memory/memory-audit-event-entity'
import { MemoryExportEntity } from '../chatbot/agent-memory/memory-export-entity'
import { ProjectCompliancePackEntity } from '../chatbot/agent-memory/project-compliance-pack-entity'
import { LicenseActivationCodeEntity } from '../license/license-activation-code-entity'
import { LicenseKeyEntity } from '../license/license-key-entity'
import { EngineTelemetryEventEntity } from '../telemetry/engine-telemetry-entity'
import { PlatformLicenseStateEntity } from '../license/platform-license-state-entity'
import { MemoryEdgeEntity } from '../chatbot/agent-memory/memory-edge-entity'
import { MemoryEntityEntity } from '../chatbot/agent-memory/memory-entity-entity'

import { FileEntity } from '../file/file.entity'
import { FlagEntity } from '../flags/flag.entity'

import { FloByteApiKeyEntity } from '../flobyte/api-keys/api-key.entity'
import { FloByteAuditEventEntity } from '../flobyte/audit-logs/audit-event.entity'
import { FloBytePlatformPlanEntity } from '../flobyte/billing/billing.entity'
import { ChargeableActionEntity } from '../flobyte/billing/chargeable-action.entity'
import { FloBytePlanDefinitionEntity } from '../flobyte/billing/plan-definition.entity'
import { UsageRateEntity } from '../flobyte/billing/usage-rate-entity'
import { UsageRecordEntity } from '../flobyte/billing/usage-record-entity'
import { FloByteEventDestinationEntity } from '../flobyte/event-streaming/event-destination.entity'
import { FloByteSigningKeyEntity } from '../flobyte/signing-keys/signing-key.entity'

import { KnowledgeBaseAccessEventEntity } from '../knowledge-base/knowledge-base-access-event.entity'
import { KnowledgeBaseChunkEntity } from '../knowledge-base/knowledge-base-chunk.entity'
import { KnowledgeBaseDocumentEntity } from '../knowledge-base/knowledge-base-document.entity'
import { KnowledgeBaseEntity } from '../knowledge-base/knowledge-base.entity'

import { McpExternalServerEntity } from '../mcp/mcp-external-server-entity'
import { McpServerEntity } from '../mcp/mcp-entity'
import { BrainEntity } from '../brain/brain-entity'
import { BrainConnectorSourceEntity } from '../brain/brain-connector-source-entity'
import { PlatformSecretEntity } from '../secret/platform-secret-entity'
import { SecretAccessGrantEntity } from '../secret/secret-access-grant-entity'
import { MeshKeyEntity } from '../mesh-key/mesh-key-entity'
import { OAuthClientEntity } from '../mcp-oauth/oauth-client-entity'
import { OAuthTokenEntity } from '../mcp-oauth/oauth-token-entity'
import { BrainCallLedgerEntity, BrainSubscriptionEntity } from '../marketplace/brain-usage-entity'
import { BrainChargeEntity, MarketplaceSettingsEntity, PayoutEntity, SellerAccountEntity } from '../marketplace/marketplace-entity'

import { AgentAlertEntity } from '../observability/agent-alert-entity'
import { AgentMetricEntity } from '../observability/agent-metric-entity'

import { PlatformEntity } from '../platform/platform.entity'
import { ProjectMemberEntity } from '../project-members/project-member.entity'
import { FloByteProjectRoleEntity } from '../flobyte/project-roles/project-role.entity'
import { ProjectRoleEntity } from '../project-roles/project-role.entity'
import { ProjectPlanEntity } from '../project/project-plan.entity'
import { ProjectEntity } from '../project/project-entity'

import { ProviderEntity } from '../provider/provider.entity'
import { ScheduledTaskEntity } from '../scheduled-task/scheduled-task-entity'

import { UserBadgeEntity } from '../user/badges/badge-entity'
import { UserEntity } from '../user/user-entity'
import { UserInvitationEntity } from '../user-invitations/user-invitation.entity'
// Flow canvas (restored)
import { FlowEntity } from '../flows/flow/flow.entity'
import { FlowVersionEntity } from '../flows/flow-version/flow-version-entity'
import { FlowRunEntity } from '../flows/flow-run/flow-run-entity'
import { FolderEntity } from '../flows/folder/folder.entity'
import { AppConnectionEntity } from '../app-connection/app-connection.entity'
import { PieceMetadataEntity } from '../pieces/metadata/piece-metadata-entity'
import { TagEntity } from '../pieces/tags/tag-entity'
import { PieceTagEntity } from '../pieces/tags/pieces/piece-tag.entity'
import { StoreEntryEntity } from '../store-entry/store-entry-entity'
import { TriggerSourceEntity } from '../trigger/trigger-source/trigger-source-entity'
import { TriggerEventEntity } from '../trigger/trigger-events/trigger-event.entity'
import { AppEventRoutingEntity } from '../trigger/app-event-routing/app-event-routing.entity'

import { system } from '../helper/system/system'
import { createPGliteDataSource } from './pglite-connection'
import { createPostgresDataSource } from './postgres-connection'

const databaseType = system.get(AppSystemProp.DB_TYPE)

function getEntities(): EntitySchema<unknown>[] {
    return [
        // Identity / auth
        UserEntity,
        UserIdentityEntity,
        UserInvitationEntity,
        UserBadgeEntity,
        OtpEntity,

        // Platform / project / org
        PlatformEntity,
        ProjectEntity,
        ProjectPlanEntity,
        ProjectMemberEntity,
        ProjectRoleEntity,
        FloByteProjectRoleEntity,

        // Core
        FileEntity,
        FlagEntity,

        // AI providers
        AIProviderEntity,
        ProviderEntity,

        // Billing (Lago) + audit + api keys
        FloBytePlatformPlanEntity,
        FloBytePlanDefinitionEntity,
        ChargeableActionEntity,
        UsageRecordEntity,
        UsageRateEntity,
        FloByteApiKeyEntity,
        FloByteSigningKeyEntity,
        FloByteAuditEventEntity,
        FloByteEventDestinationEntity,

        // Knowledge base (embeddings substrate for memory)
        KnowledgeBaseEntity,
        KnowledgeBaseDocumentEntity,
        KnowledgeBaseChunkEntity,
        KnowledgeBaseAccessEventEntity,

        // Memory (the product)
        AgentMemoryItemEntity,
        AgentMemoryFeedbackEntity,
        AgentMemoryBlockEntity,
        AgentUserProfileEntity,
        MemoryAuditEventEntity,
        MemoryExportEntity,
        ProjectCompliancePackEntity,
        LicenseActivationCodeEntity,
        LicenseKeyEntity,
        PlatformLicenseStateEntity,
        EngineTelemetryEventEntity,
        MemoryEntityEntity,
        MemoryEdgeEntity,

        // Agent contact / chat identity (memory scoping substrate)
        AgentContactEntity,
        AgentContactEventEntity,
        AgentChatIdentityEntity,
        AgentChatIdentityLinkEntity,

        // MCP
        McpServerEntity,
        BrainEntity,
        BrainConnectorSourceEntity,
        PlatformSecretEntity,
        SecretAccessGrantEntity,
        MeshKeyEntity,
        OAuthClientEntity,
        OAuthTokenEntity,
        // Marketplace (MR-14)
        MarketplaceSettingsEntity,
        SellerAccountEntity,
        PayoutEntity,
        BrainCallLedgerEntity,
        BrainSubscriptionEntity,
        BrainChargeEntity,
        McpExternalServerEntity,

        // System / observability
        ScheduledTaskEntity,
        AgentMetricEntity,
        AgentAlertEntity,

        // Flow canvas (restored) — gated so a flag-off boot is byte-identical to
        // before (no extra entity metadata loaded). Enable with FLOW_CANVAS_ENABLED.
        ...(process.env.FLOW_CANVAS_ENABLED === 'true' ? [
            FlowEntity,
            FlowVersionEntity,
            FlowRunEntity,
            FolderEntity,
            AppConnectionEntity,
            PieceMetadataEntity,
            TagEntity,
            PieceTagEntity,
            StoreEntryEntity,
            TriggerSourceEntity,
            TriggerEventEntity,
            AppEventRoutingEntity,
        ] : []),
    ]
}

export const commonProperties = {
    subscribers: [],
    entities: getEntities(),
}

let _databaseConnection: DataSource | null = null

const createDataSource = (): DataSource => {
    switch (databaseType) {
        case DatabaseType.PGLITE:
            return createPGliteDataSource()
        case DatabaseType.POSTGRES:
        default:
            return createPostgresDataSource()
    }
}

export const databaseConnection = (): DataSource => {
    if (isNil(_databaseConnection)) {
        _databaseConnection = createDataSource()
    }
    return _databaseConnection
}

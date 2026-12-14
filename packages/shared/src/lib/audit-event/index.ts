import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common/base-model'

export enum FloByteEventName {
    FLOW_CREATED = 'flow.created',
    FLOW_PUBLISHED = 'flow.published',
    FLOW_DELETED = 'flow.deleted',
    CONNECTION_CREATED = 'connection.created',
    CONNECTION_DELETED = 'connection.deleted',
    MEMBER_INVITED = 'member.invited',
    MEMBER_REMOVED = 'member.removed',
    ROLE_CHANGED = 'role.changed',
    USER_SIGNED_IN = 'user.signed_in',
    SSO_LOGIN = 'sso.login',
    MFA_ENABLED = 'mfa.enabled',
    SIGNING_KEY_CREATED = 'signing_key.created',
    SIGNING_KEY_DELETED = 'signing_key.deleted',
    API_KEY_CREATED = 'api_key.created',
    API_KEY_DELETED = 'api_key.deleted',
    SETTINGS_CHANGED = 'settings.changed',
    COMPOSIO_CONNECTION_CREATED = 'composio.connection_created',
    COMPOSIO_CONNECTION_DELETED = 'composio.connection_deleted',
    COMPOSIO_ACTION_EXECUTED = 'composio.action_executed',
    OAUTH_CONNECTION_CREATED = 'oauth.connection_created',
    OAUTH_CONNECTION_DELETED = 'oauth.connection_deleted',
    AGENT_TOOL_CALLED = 'agent.tool_called',
    AGENT_CONVERSATION = 'agent.conversation',
    AGENT_TOOLS_SELECTED = 'agent.tools_selected',
    AGENT_LLM_CALL = 'agent.llm_call',
    AGENT_ERROR = 'agent.error',
    AGENT_REFLECTION = 'agent.reflection',
    FLOW_RUN_COMPLETED = 'flow_run.completed',
    // Compliance events
    COMPLIANCE_DATA_EXPORTED = 'compliance.data_exported',
    COMPLIANCE_DATA_ERASED = 'compliance.data_erased',
    // Enterprise security events
    API_KEY_SCOPED = 'api_key.scoped',
    SSO_LOGIN_FAILED = 'sso.login_failed',
    MFA_DISABLED = 'mfa.disabled',
    IP_BLOCKED = 'ip.blocked',
    PROJECT_MEMBER_ADDED = 'project.member_added',
    PROJECT_MEMBER_REMOVED = 'project.member_removed',
}

export const AuditEvent = Type.Object({
    ...BaseModelSchema,
    platformId: Type.String(),
    projectId: Type.Optional(Type.String()),
    userId: Type.Optional(Type.String()),
    userEmail: Type.Optional(Type.String()),
    projectDisplayName: Type.Optional(Type.String()),
    action: Type.String(),
    data: Type.Optional(Type.Unknown()),
    ip: Type.Optional(Type.String()),
    signature: Type.Optional(Type.String()),
})

export type AuditEvent = Static<typeof AuditEvent>

export const ListAuditEventsRequest = Type.Object({
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number()),
    action: Type.Optional(Type.Array(Type.Enum(FloByteEventName))),
    projectId: Type.Optional(Type.String()),
    userId: Type.Optional(Type.String()),
    createdBefore: Type.Optional(Type.String()),
    createdAfter: Type.Optional(Type.String()),
})

export type ListAuditEventsRequest = Static<typeof ListAuditEventsRequest>

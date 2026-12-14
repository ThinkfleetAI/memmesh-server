import { Static, Type } from '@sinclair/typebox'
import { AppConnectionWithoutSensitiveData } from '../app-connection/app-connection'
import { BaseModelSchema } from '../common/base-model'
import { Flow } from '../flows/flow'
import { FlowOperationRequest } from '../flows/operations'
import { FlowVersion } from '../flows/flow-version'
import { FlowRun } from '../flow-run/flow-run'
import { Folder } from '../flows/folders/folder'
import { Project } from '../project'
import { ProjectRelease } from '../project-release/project-release'
import { ProjectRole } from '../project-role/project-role'
import { SigningKey } from '../signing-key'
import { User } from '../user'

export enum ApplicationEventName {
    FLOW_CREATED = 'flow.created',
    FLOW_DELETED = 'flow.deleted',
    FLOW_UPDATED = 'flow.updated',
    FLOW_RUN_RESUMED = 'flow.run.resumed',
    FLOW_RUN_STARTED = 'flow.run.started',
    FLOW_RUN_FINISHED = 'flow.run.finished',
    FOLDER_CREATED = 'folder.created',
    FOLDER_UPDATED = 'folder.updated',
    FOLDER_DELETED = 'folder.deleted',
    CONNECTION_UPSERTED = 'connection.upserted',
    CONNECTION_DELETED = 'connection.deleted',
    USER_SIGNED_UP = 'user.signed.up',
    USER_SIGNED_IN = 'user.signed.in',
    USER_PASSWORD_RESET = 'user.password.reset',
    USER_EMAIL_VERIFIED = 'user.email.verified',
    SIGNING_KEY_CREATED = 'signing.key.created',
    PROJECT_ROLE_CREATED = 'project.role.created',
    PROJECT_ROLE_DELETED = 'project.role.deleted',
    PROJECT_ROLE_UPDATED = 'project.role.updated',
    PROJECT_RELEASE_CREATED = 'project.release.created',
}

const UserMeta = Type.Pick(User, ['email', 'id', 'firstName', 'lastName'])

const BaseAuditEventProps = {
    ...BaseModelSchema,
    platformId: Type.String(),
    projectId: Type.Optional(Type.String()),
    projectDisplayName: Type.Optional(Type.String()),
    userId: Type.Optional(Type.String()),
    userEmail: Type.Optional(Type.String()),
    ip: Type.Optional(Type.String()),
}

export const ConnectionEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Union([
        Type.Literal(ApplicationEventName.CONNECTION_DELETED),
        Type.Literal(ApplicationEventName.CONNECTION_UPSERTED),
    ]),
    data: Type.Object({
        connection: Type.Pick(AppConnectionWithoutSensitiveData, [
            'displayName',
            'externalId',
            'pieceName',
            'status',
            'type',
            'id',
            'created',
            'updated',
        ]),
        project: Type.Optional(Type.Pick(Project, ['displayName'])),
    }),
})
export type ConnectionEvent = Static<typeof ConnectionEvent>

export const FolderEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Union([
        Type.Literal(ApplicationEventName.FOLDER_UPDATED),
        Type.Literal(ApplicationEventName.FOLDER_CREATED),
        Type.Literal(ApplicationEventName.FOLDER_DELETED),
    ]),
    data: Type.Object({
        folder: Type.Pick(Folder, ['id', 'displayName', 'created', 'updated']),
        project: Type.Optional(Type.Pick(Project, ['displayName'])),
    }),
})
export type FolderEvent = Static<typeof FolderEvent>

export const FlowRunEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Union([
        Type.Literal(ApplicationEventName.FLOW_RUN_STARTED),
        Type.Literal(ApplicationEventName.FLOW_RUN_FINISHED),
        Type.Literal(ApplicationEventName.FLOW_RUN_RESUMED),
    ]),
    data: Type.Object({
        flowRun: Type.Pick(FlowRun, [
            'id',
            'startTime',
            'finishTime',
            'duration',
            'triggeredBy',
            'environment',
            'flowId',
            'flowVersionId',
            'stepNameToTest',
            'flowDisplayName',
            'status',
        ]),
        project: Type.Optional(Type.Pick(Project, ['displayName'])),
    }),
})
export type FlowRunEvent = Static<typeof FlowRunEvent>

export const FlowCreatedEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Literal(ApplicationEventName.FLOW_CREATED),
    data: Type.Object({
        flow: Type.Pick(Flow, ['id', 'created', 'updated']),
        project: Type.Optional(Type.Pick(Project, ['displayName'])),
    }),
})
export type FlowCreatedEvent = Static<typeof FlowCreatedEvent>

export const FlowDeletedEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Literal(ApplicationEventName.FLOW_DELETED),
    data: Type.Object({
        flow: Type.Pick(Flow, ['id', 'created', 'updated']),
        flowVersion: Type.Pick(FlowVersion, [
            'id',
            'displayName',
            'flowId',
            'created',
            'updated',
        ]),
        project: Type.Optional(Type.Pick(Project, ['displayName'])),
    }),
})
export type FlowDeletedEvent = Static<typeof FlowDeletedEvent>

export const FlowUpdatedEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Literal(ApplicationEventName.FLOW_UPDATED),
    data: Type.Object({
        flowVersion: Type.Pick(FlowVersion, [
            'id',
            'displayName',
            'flowId',
            'created',
            'updated',
        ]),
        request: FlowOperationRequest,
        project: Type.Optional(Type.Pick(Project, ['displayName'])),
    }),
})
export type FlowUpdatedEvent = Static<typeof FlowUpdatedEvent>

export const AuthenticationEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Union([
        Type.Literal(ApplicationEventName.USER_SIGNED_IN),
        Type.Literal(ApplicationEventName.USER_PASSWORD_RESET),
        Type.Literal(ApplicationEventName.USER_EMAIL_VERIFIED),
    ]),
    data: Type.Object({
        user: Type.Optional(UserMeta),
    }),
})
export type AuthenticationEvent = Static<typeof AuthenticationEvent>

export const SignUpEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Literal(ApplicationEventName.USER_SIGNED_UP),
    data: Type.Object({
        source: Type.Union([
            Type.Literal('credentials'),
            Type.Literal('sso'),
            Type.Literal('managed'),
        ]),
        user: Type.Optional(UserMeta),
    }),
})
export type SignUpEvent = Static<typeof SignUpEvent>

export const SigningKeyEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Union([
        Type.Literal(ApplicationEventName.SIGNING_KEY_CREATED),
    ]),
    data: Type.Object({
        signingKey: Type.Pick(SigningKey, [
            'id',
            'created',
            'updated',
            'displayName',
        ]),
    }),
})
export type SigningKeyEvent = Static<typeof SigningKeyEvent>

export const ProjectRoleEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Union([
        Type.Literal(ApplicationEventName.PROJECT_ROLE_CREATED),
        Type.Literal(ApplicationEventName.PROJECT_ROLE_UPDATED),
        Type.Literal(ApplicationEventName.PROJECT_ROLE_DELETED),
    ]),
    data: Type.Object({
        projectRole: Type.Pick(ProjectRole, [
            'id',
            'created',
            'updated',
            'name',
            'permissions',
            'platformId',
        ]),
    }),
})
export type ProjectRoleEvent = Static<typeof ProjectRoleEvent>

export const ProjectReleaseEvent = Type.Object({
    ...BaseAuditEventProps,
    action: Type.Literal(ApplicationEventName.PROJECT_RELEASE_CREATED),
    data: Type.Object({
        release: Type.Pick(ProjectRelease, [
            'name',
            'description',
            'type',
            'projectId',
            'importedByUser',
        ]),
    }),
})
export type ProjectReleaseEvent = Static<typeof ProjectReleaseEvent>

export const ApplicationEvent = Type.Union([
    ConnectionEvent,
    FlowCreatedEvent,
    FlowDeletedEvent,
    FlowUpdatedEvent,
    FlowRunEvent,
    AuthenticationEvent,
    FolderEvent,
    SignUpEvent,
    SigningKeyEvent,
    ProjectRoleEvent,
    ProjectReleaseEvent,
])
export type ApplicationEvent = Static<typeof ApplicationEvent>

export function summarizeApplicationEvent(_event: ApplicationEvent): string {
    return ''
}

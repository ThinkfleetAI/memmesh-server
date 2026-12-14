import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    CreateChatIdentityRequest,
    LinkChatIdentityRequest,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { agentChatIdentityService } from './agent-chat-identity-service'

const IdentitySecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER],
            Permission.WRITE_CHATBOT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['chat-identity'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const IdentityReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER],
            Permission.READ_CHATBOT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['chat-identity'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

export const agentChatIdentityController: FastifyPluginAsyncTypebox = async (app) => {

    // GET / — list identities
    app.get('/', {
        ...IdentityReadSecurity,
        schema: { ...IdentityReadSecurity.schema, description: 'List chat identities' },
    }, async (req) => {
        return agentChatIdentityService(req.log).list(req.projectId)
    })

    // POST / — create identity
    app.post('/', {
        ...IdentitySecurity,
        schema: {
            ...IdentitySecurity.schema,
            description: 'Create a chat identity',
            body: CreateChatIdentityRequest,
        },
    }, async (req) => {
        return agentChatIdentityService(req.log).create({
            projectId: req.projectId,
            request: req.body,
        })
    })

    // GET /:identityId — get identity
    app.get('/:identityId', {
        ...IdentityReadSecurity,
        schema: {
            ...IdentityReadSecurity.schema,
            description: 'Get a chat identity',
            params: Type.Object({ projectId: ApId, identityId: ApId }),
        },
    }, async (req) => {
        return agentChatIdentityService(req.log).get(req.params.identityId)
    })

    // DELETE /:identityId — delete identity
    app.delete('/:identityId', {
        ...IdentitySecurity,
        schema: {
            ...IdentitySecurity.schema,
            description: 'Delete a chat identity',
            params: Type.Object({ projectId: ApId, identityId: ApId }),
        },
    }, async (req) => {
        await agentChatIdentityService(req.log).delete(req.params.identityId, req.projectId)
        return {}
    })

    // GET /:identityId/links — get links for an identity
    app.get('/:identityId/links', {
        ...IdentityReadSecurity,
        schema: {
            ...IdentityReadSecurity.schema,
            description: 'Get channel links for a chat identity',
            params: Type.Object({ projectId: ApId, identityId: ApId }),
        },
    }, async (req) => {
        return agentChatIdentityService(req.log).getLinks(req.params.identityId)
    })

    // POST /:identityId/links — link a channel user to an identity
    app.post('/:identityId/links', {
        ...IdentitySecurity,
        schema: {
            ...IdentitySecurity.schema,
            description: 'Link a channel user to a chat identity',
            params: Type.Object({ projectId: ApId, identityId: ApId }),
            body: LinkChatIdentityRequest,
        },
    }, async (req) => {
        return agentChatIdentityService(req.log).linkIdentity({
            chatIdentityId: req.params.identityId,
            request: req.body,
        })
    })

    // DELETE /:identityId/links/:linkId — remove a link
    app.delete('/:identityId/links/:linkId', {
        ...IdentitySecurity,
        schema: {
            ...IdentitySecurity.schema,
            description: 'Remove a channel link from a chat identity',
            params: Type.Object({ projectId: ApId, identityId: ApId, linkId: ApId }),
        },
    }, async (req) => {
        await agentChatIdentityService(req.log).unlinkIdentity(req.params.linkId)
        return {}
    })

    // POST /resolve — resolve an identity from channel+platformUserId
    app.post('/resolve', {
        ...IdentityReadSecurity,
        schema: {
            ...IdentityReadSecurity.schema,
            description: 'Resolve a chat identity from channel type and platform user ID',
            body: Type.Object({
                channelType: Type.String({ minLength: 1 }),
                platformUserId: Type.String({ minLength: 1 }),
            }),
        },
    }, async (req) => {
        return agentChatIdentityService(req.log).resolveIdentity({
            channelType: req.body.channelType,
            platformUserId: req.body.platformUserId,
        })
    })
}

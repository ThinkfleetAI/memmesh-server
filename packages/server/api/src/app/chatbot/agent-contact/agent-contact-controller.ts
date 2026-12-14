import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    CreateContactRequest,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
    UpdateContactRequest,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { agentContactService } from './agent-contact-service'

const ContactSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_CHATBOT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['agent-contacts'],
        params: Type.Object({ projectId: ApId, chatbotId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const ContactReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_CHATBOT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['agent-contacts'],
        params: Type.Object({ projectId: ApId, chatbotId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

export const agentContactController: FastifyPluginAsyncTypebox = async (app) => {

    app.get('/', {
        ...ContactReadSecurity,
        schema: { ...ContactReadSecurity.schema, description: 'List contacts for a chatbot' },
    }, async (req) => {
        return agentContactService(req.log).list(req.params.chatbotId)
    })

    app.post('/', {
        ...ContactSecurity,
        schema: {
            ...ContactSecurity.schema,
            description: 'Add a contact to a chatbot',
            body: CreateContactRequest,
        },
    }, async (req) => {
        return agentContactService(req.log).create({
            chatbotId: req.params.chatbotId,
            projectId: req.projectId,
            request: req.body,
        })
    })

    app.patch('/:contactId', {
        ...ContactSecurity,
        schema: {
            ...ContactSecurity.schema,
            description: 'Update a contact',
            params: Type.Object({ projectId: ApId, chatbotId: ApId, contactId: ApId }),
            body: UpdateContactRequest,
        },
    }, async (req) => {
        return agentContactService(req.log).update({
            contactId: req.params.contactId,
            chatbotId: req.params.chatbotId,
            request: req.body,
        })
    })

    app.delete('/:contactId', {
        ...ContactSecurity,
        schema: {
            ...ContactSecurity.schema,
            description: 'Delete a contact',
            params: Type.Object({ projectId: ApId, chatbotId: ApId, contactId: ApId }),
        },
    }, async (req) => {
        await agentContactService(req.log).delete(req.params.contactId, req.params.chatbotId)
        return {}
    })
}

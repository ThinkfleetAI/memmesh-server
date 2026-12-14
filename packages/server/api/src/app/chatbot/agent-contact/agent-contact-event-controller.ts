import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    ContactEventType,
    CreateContactEventRequest,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { agentContactEventService } from './agent-contact-event-service'

const EventSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_CHATBOT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['contact-events'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const EventReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_CHATBOT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['contact-events'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

export const agentContactEventController: FastifyPluginAsyncTypebox = async (app) => {

    app.get('/', {
        ...EventReadSecurity,
        schema: {
            ...EventReadSecurity.schema,
            description: 'List contact events',
            querystring: Type.Object({
                contactId: Type.Optional(Type.String()),
                eventType: Type.Optional(Type.Enum(ContactEventType)),
                since: Type.Optional(Type.String()),
                // Bumped from 100 → 500. Operator-facing feeds (analytics
                // page, recent-activity sidecar) ask for ~200 at a time
                // and the 100 cap silently 400s the query. 500 stays
                // safely under the practical UI render budget.
                limit: Type.Optional(Type.Number({ minimum: 1, maximum: 500 })),
                offset: Type.Optional(Type.Number({ minimum: 0 })),
            }),
        },
    }, async (req) => {
        return agentContactEventService(req.log).list({
            projectId: req.params.projectId,
            contactId: req.query.contactId,
            eventType: req.query.eventType,
            since: req.query.since,
            limit: req.query.limit,
            offset: req.query.offset,
        })
    })

    app.post('/', {
        ...EventSecurity,
        schema: {
            ...EventSecurity.schema,
            description: 'Create a contact event',
            body: CreateContactEventRequest,
        },
    }, async (req) => {
        return agentContactEventService(req.log).create({
            projectId: req.params.projectId,
            request: req.body,
        })
    })

    app.get('/types', {
        ...EventReadSecurity,
        schema: {
            ...EventReadSecurity.schema,
            description: 'List distinct event types logged for this project',
            response: {
                200: Type.Object({ types: Type.Array(Type.String()) }),
            },
        },
    }, async (req) => {
        const types = await agentContactEventService(req.log).listTypes(req.params.projectId)
        return { types }
    })

    app.delete('/:eventId', {
        ...EventSecurity,
        schema: {
            ...EventSecurity.schema,
            description: 'Delete a contact event',
            params: Type.Object({ projectId: ApId, eventId: ApId }),
        },
    }, async (req) => {
        await agentContactEventService(req.log).delete(req.params.eventId, req.params.projectId)
        return {}
    })
}

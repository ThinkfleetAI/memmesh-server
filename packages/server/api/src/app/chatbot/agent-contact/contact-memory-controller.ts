import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    LookupContactRequest,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { agentContactService } from './agent-contact-service'
import { contactProfileService } from '../agent-memory/contact-profile-service'

/**
 * Project-scoped contact memory routes.
 *
 * Unlike the chatbot-scoped agent-contact-controller, these endpoints
 * don't require a chatbotId — they're the entry point for external
 * systems, flows, and MCP tools that want to look up / project a
 * contact by any identifier.
 *
 * Mounted at: /v1/projects/:projectId/contacts
 */
export const contactMemoryController: FastifyPluginAsyncTypebox = async (app) => {

    const WriteSecurity = {
        config: {
            security: securityAccess.project(
                [PrincipalType.USER, PrincipalType.SERVICE, PrincipalType.ENGINE],
                Permission.WRITE_CHATBOT,
                { type: ProjectResourceType.PARAM },
            ),
        },
    }

    const ReadSecurity = {
        config: {
            security: securityAccess.project(
                [PrincipalType.USER, PrincipalType.SERVICE, PrincipalType.ENGINE],
                Permission.READ_CHATBOT,
                { type: ProjectResourceType.PARAM },
            ),
        },
    }

    // GET / — list all contacts for the project (for the Contact Memory browser UI).
    // Returns up to 500 rows ordered by priority DESC then name.
    app.get('/', {
        ...ReadSecurity,
        schema: {
            tags: ['contact-memory'],
            description: 'List all contacts for this project (first 500 by priority).',
            params: Type.Object({ projectId: ApId }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }, async (req) => {
        const contacts = await agentContactService(req.log).listByProject(req.params.projectId)
        return { contacts: contacts.slice(0, 500), total: contacts.length }
    })

    // POST /lookup — find-or-optionally-create a contact by identifier
    app.post('/lookup', {
        ...WriteSecurity,
        schema: {
            tags: ['contact-memory'],
            description: 'Look up a contact by phone, email, or external ID. Optionally auto-create if not found.',
            params: Type.Object({ projectId: ApId }),
            body: LookupContactRequest,
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }, async (req) => {
        const { phone, email, externalId, autoCreate, chatbotId, defaults } = req.body

        if (!phone && !email && !externalId) {
            return { contact: null, created: false, error: 'At least one of phone, email, externalId is required' }
        }

        if (autoCreate) {
            if (!chatbotId) {
                return { contact: null, created: false, error: 'chatbotId is required when autoCreate=true' }
            }
            const result = await agentContactService(req.log).findOrCreateByIdentifier({
                chatbotId,
                projectId: req.params.projectId,
                phone,
                email,
                externalId,
                defaults,
            })
            return { contact: result.contact, created: result.created }
        }

        const contact = await agentContactService(req.log).findByIdentifier({
            projectId: req.params.projectId,
            phone,
            email,
            externalId,
        })
        return { contact, created: false }
    })

    // GET /:contactId/profile — structured profile projection
    app.get('/:contactId/profile', {
        ...ReadSecurity,
        schema: {
            tags: ['contact-memory'],
            description: 'Get the structured memory profile for a contact',
            params: Type.Object({ projectId: ApId, contactId: ApId }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }, async (req) => {
        const profile = await contactProfileService(req.log).getByContactId({
            projectId: req.params.projectId,
            contactId: req.params.contactId,
        })
        if (!profile) {
            return { profile: null, error: 'Contact not found' }
        }
        return { profile }
    })

    // POST /lookup-profile — look up by identifier AND return full profile in one call
    app.post('/lookup-profile', {
        ...ReadSecurity,
        schema: {
            tags: ['contact-memory'],
            description: 'Look up a contact by identifier and return their structured memory profile in one call',
            params: Type.Object({ projectId: ApId }),
            body: Type.Object({
                phone: Type.Optional(Type.String()),
                email: Type.Optional(Type.String()),
                externalId: Type.Optional(Type.Object({
                    systemKey: Type.String({ minLength: 1 }),
                    value: Type.String({ minLength: 1 }),
                })),
            }),
            security: [SERVICE_KEY_SECURITY_OPENAPI],
        },
    }, async (req) => {
        const profile = await contactProfileService(req.log).getByIdentifier({
            projectId: req.params.projectId,
            ...req.body,
        })
        return { profile: profile ?? null }
    })
}

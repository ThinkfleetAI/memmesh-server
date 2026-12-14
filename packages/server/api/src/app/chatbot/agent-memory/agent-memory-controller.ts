import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import { readableAudiences } from './memory-audience'
import {
    ApId,
    ConfirmMemoryRequest,
    CreateMemoryFeedbackRequest,
    CreateMemoryItemRequest,
    ListMemoryRequest,
    MemoryFeedbackRating,
    MemoryItemSource,
    MAX_REWRITE_CHARS,
    MemoryItemType,
    MemoryScope,
    MemoryStatus,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
    UpdateMemoryItemRequest,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { agentMemoryService } from './agent-memory-item-service'

export const agentMemoryController: FastifyPluginAsyncTypebox = async (app) => {

    // GET / — list memory items for a chatbot
    app.get('/', ListMemoryRoute, async (req) => {
        return agentMemoryService(req.log).list({
            projectId: req.projectId,
            chatbotId: req.params.chatbotId,
            type: req.query.type as MemoryItemType | undefined,
            scope: req.query.scope as MemoryScope | undefined,
            status: req.query.status as MemoryStatus | undefined,
            source: req.query.source as MemoryItemSource | undefined,
            limit: req.query.limit,
            offset: req.query.offset,
        })
    })

    // POST / — create a memory item
    app.post('/', CreateMemoryRoute, async (req) => {
        return agentMemoryService(req.log).create({
            projectId: req.projectId,
            platformId: req.principal.platform.id,
            request: {
                ...req.body,
                chatbotId: req.params.chatbotId,
            },
        })
    })

    // PATCH /:memoryId — update a memory item
    app.patch('/:memoryId', UpdateMemoryRoute, async (req) => {
        return agentMemoryService(req.log).update({
            id: req.params.memoryId,
            platformId: req.principal.platform.id,
            projectId: req.projectId,
            request: req.body,
        })
    })

    // POST /:memoryId/confirm — confirm or reject a pending memory
    app.post('/:memoryId/confirm', ConfirmMemoryRoute, async (req) => {
        return agentMemoryService(req.log).setStatus({
            id: req.params.memoryId,
            projectId: req.projectId,
            status: req.body.status,
            userId: req.principal.id,
        })
    })

    // POST /search — semantic search memory items
    app.post('/search', SearchMemoryRoute, async (req) => {
        return agentMemoryService(req.log).search({
            projectId: req.projectId,
            platformId: req.principal.platform.id,
            // The whole ACL hangs off this line. Everything below it was built
            // and then never called: `readableAudiences` had no call site, so
            // every read fell to the fail-safe default and the audience column
            // did nothing.
            audience: readableAudiences({
                id: req.principal.id,
                type: req.principal.type,
                projectId: req.projectId,
            }),
            query: req.body.query,
            chatbotId: req.params.chatbotId,
            chatIdentityId: req.body.chatIdentityId,
            scope: req.body.scope as MemoryScope | undefined,
            status: req.body.status as MemoryStatus | undefined,
            limit: req.body.limit,
            skipTrivialQueries: req.body.skipTrivialQueries,
            rewrittenQuery: req.body.rewrittenQuery,
        })
    })

    // POST /:memoryId/feedback — rate a memory
    app.post('/:memoryId/feedback', FeedbackRoute, async (req) => {
        await agentMemoryService(req.log).addFeedback({
            memoryId: req.params.memoryId,
            responseId: req.body.responseId,
            rating: req.body.rating,
            comment: req.body.comment,
            userId: req.principal.id,
        })
        return {}
    })

    // GET /:memoryId/feedback — list feedback for a memory
    app.get('/:memoryId/feedback', ListFeedbackRoute, async (req) => {
        return agentMemoryService(req.log).listFeedback({
            memoryId: req.params.memoryId,
        })
    })

    // DELETE /:memoryId — delete a memory item
    app.delete('/:memoryId', DeleteMemoryRoute, async (req) => {
        await agentMemoryService(req.log).delete(req.params.memoryId, req.projectId)
        return {}
    })
}

// ─── Route schemas ───────────────────────────────────────────────────

const MemoryReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_CHATBOT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['agent-memory'],
        params: Type.Object({ projectId: ApId, chatbotId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const MemoryWriteSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_CHATBOT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['agent-memory'],
        params: Type.Object({ projectId: ApId, chatbotId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const ListMemoryRoute = {
    ...MemoryReadSecurity,
    schema: {
        ...MemoryReadSecurity.schema,
        description: 'List memory items for a chatbot',
        querystring: Type.Object({
            type: Type.Optional(Type.String()),
            scope: Type.Optional(Type.String()),
            status: Type.Optional(Type.String()),
            source: Type.Optional(Type.String()),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
            offset: Type.Optional(Type.Number({ minimum: 0 })),
        }),
    },
}

const CreateMemoryRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description: 'Create a memory item',
        body: CreateMemoryItemRequest,
    },
}

const UpdateMemoryRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description: 'Update a memory item',
        params: Type.Object({ projectId: ApId, chatbotId: ApId, memoryId: ApId }),
        body: UpdateMemoryItemRequest,
    },
}

const ConfirmMemoryRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description: 'Confirm or reject a pending memory',
        params: Type.Object({ projectId: ApId, chatbotId: ApId, memoryId: ApId }),
        body: ConfirmMemoryRequest,
    },
}

const SearchMemoryRoute = {
    ...MemoryReadSecurity,
    schema: {
        ...MemoryReadSecurity.schema,
        description: 'Search memory items by semantic similarity',
        body: Type.Object({
            query: Type.String({ minLength: 1 }),
            chatIdentityId: Type.Optional(Type.String()),
            scope: Type.Optional(Type.String()),
            status: Type.Optional(Type.String()),
            limit: Type.Optional(Type.Number({ minimum: 1, maximum: 50 })),
            // Return an empty page immediately for a query with no semantic
            // signal ("ok", "thanks", a slash command), before the query
            // embedding and the cross-encoder run. AUTOMATIC recall only —
            // an explicit search tool call must not set it.
            skipTrivialQueries: Type.Optional(Type.Boolean()),
            // A model-written restatement of `query` as a question about the
            // user's stored context. Embedded IN PLACE OF `query` for the
            // dense arm only; re-validated server-side and dropped on doubt.
            rewrittenQuery: Type.Optional(Type.String({ maxLength: MAX_REWRITE_CHARS })),
        }),
    },
}

const FeedbackRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description: 'Submit feedback on a memory item',
        params: Type.Object({ projectId: ApId, chatbotId: ApId, memoryId: ApId }),
        body: Type.Object({
            responseId: Type.Optional(Type.String()),
            rating: Type.Enum(MemoryFeedbackRating),
            comment: Type.Optional(Type.String()),
        }),
    },
}

const ListFeedbackRoute = {
    ...MemoryReadSecurity,
    schema: {
        ...MemoryReadSecurity.schema,
        description: 'List feedback for a memory item',
        params: Type.Object({ projectId: ApId, chatbotId: ApId, memoryId: ApId }),
    },
}

const DeleteMemoryRoute = {
    ...MemoryWriteSecurity,
    schema: {
        ...MemoryWriteSecurity.schema,
        description: 'Delete a memory item',
        params: Type.Object({ projectId: ApId, chatbotId: ApId, memoryId: ApId }),
    },
}

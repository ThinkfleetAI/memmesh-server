import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    CreateKnowledgeBaseRequest,
    DocumentSensitivity,
    ListAccessEventsRequest,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
    UpdateDocumentGovernanceRequest,
    UpdateKnowledgeBaseRequest,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'
import { knowledgeBaseAccessEventService } from './knowledge-base-access-event-service'
import { knowledgeBaseService } from './knowledge-base-service'

export const knowledgeBaseController: FastifyPluginAsyncTypebox = async (app) => {

    app.post('/', CreateRoute, async (req) => {
        return knowledgeBaseService(req.log).create({
            projectId: req.projectId,
            brainId: req.body.brainId ?? null,
            request: req.body,
        })
    })

    app.get('/', ListRoute, async (req) => {
        return knowledgeBaseService(req.log).list({
            projectId: req.projectId,
            brainId: req.query.brainId,
        })
    })

    /**
     * The usage-visibility surface — "show me every answer that used this
     * document", "prove this principal never saw X".
     *
     * Static path, declared before `/:id` so it isn't captured as a knowledge
     * base id. Gated on READ_AUDIT rather than READ_KNOWLEDGE_BASE: being
     * allowed to search a knowledge base is not the same as being allowed to
     * read everyone else's queries against it.
     */
    app.get('/access-events', ListAccessEventsRoute, async (req) => {
        return knowledgeBaseAccessEventService(req.log).list({
            projectId: req.projectId,
            request: req.query,
        })
    })

    app.get('/:id', GetRoute, async (req) => {
        return knowledgeBaseService(req.log).getOneOrThrow({
            id: req.params.id,
            projectId: req.projectId,
        })
    })

    app.patch('/:id', UpdateRoute, async (req) => {
        return knowledgeBaseService(req.log).update({
            id: req.params.id,
            projectId: req.projectId,
            request: req.body,
        })
    })

    app.delete('/:id', DeleteRoute, async (req) => {
        await knowledgeBaseService(req.log).delete({
            id: req.params.id,
            projectId: req.projectId,
        })
        return { success: true }
    })

    /**
     * Governed retrieval. The caller's identity comes from the authenticated
     * principal, never from the body — a caller-supplied user id would let
     * anyone read as anyone.
     */
    app.post('/:id/search', SearchRoute, async (req) => {
        return knowledgeBaseService(req.log).search({
            knowledgeBaseId: req.params.id,
            projectId: req.projectId,
            platformId: req.principal.platform.id,
            principal: {
                userId: req.principal.type === PrincipalType.USER ? req.principal.id : null,
                projectId: req.projectId,
            },
            query: req.body.query,
            topK: req.body.topK,
            similarityThreshold: req.body.similarityThreshold,
            sensitivityCeiling: req.body.sensitivityCeiling,
        })
    })

    app.get('/:id/documents', ListDocumentsRoute, async (req) => {
        return knowledgeBaseService(req.log).listDocuments({
            knowledgeBaseId: req.params.id,
            projectId: req.projectId,
        })
    })

    // Reclassification is a write, not a retrieval concern: a human owns the
    // sensitivity tier and the ingest detector may never set it.
    app.patch('/:id/documents/:documentId/governance', UpdateGovernanceRoute, async (req) => {
        return knowledgeBaseService(req.log).updateGovernance({
            documentId: req.params.documentId,
            knowledgeBaseId: req.params.id,
            projectId: req.projectId,
            request: req.body,
        })
    })

    app.delete('/:id/documents/:documentId', DeleteDocumentRoute, async (req) => {
        await knowledgeBaseService(req.log).softDeleteDocument({
            documentId: req.params.documentId,
            knowledgeBaseId: req.params.id,
            projectId: req.projectId,
        })
        return { success: true }
    })
}

// ── Route configs ─────────────────────────────────────────────────────────

const ProjectParams = Type.Object({ projectId: ApId })
const IdParams = Type.Object({ projectId: ApId, id: ApId })
const DocumentParams = Type.Object({ projectId: ApId, id: ApId, documentId: ApId })

const ReadSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_KNOWLEDGE_BASE,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['knowledge-base'],
        params: ProjectParams,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const WriteSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_KNOWLEDGE_BASE,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['knowledge-base'],
        params: ProjectParams,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const AuditSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_AUDIT,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['knowledge-base'],
        params: ProjectParams,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const CreateRoute = {
    ...WriteSecurity,
    schema: {
        ...WriteSecurity.schema,
        body: Type.Composite([
            CreateKnowledgeBaseRequest,
            Type.Object({ brainId: Type.Optional(ApId) }),
        ]),
    },
}

const ListRoute = {
    ...ReadSecurity,
    schema: {
        ...ReadSecurity.schema,
        querystring: Type.Object({ brainId: Type.Optional(ApId) }),
    },
}

const GetRoute = {
    ...ReadSecurity,
    schema: { ...ReadSecurity.schema, params: IdParams },
}

const UpdateRoute = {
    ...WriteSecurity,
    schema: { ...WriteSecurity.schema, params: IdParams, body: UpdateKnowledgeBaseRequest },
}

const DeleteRoute = {
    ...WriteSecurity,
    schema: { ...WriteSecurity.schema, params: IdParams },
}

const SearchRoute = {
    ...ReadSecurity,
    schema: {
        ...ReadSecurity.schema,
        params: IdParams,
        body: Type.Object({
            query: Type.String({ minLength: 1 }),
            topK: Type.Optional(Type.Number({ minimum: 1, maximum: 100 })),
            similarityThreshold: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
            // Raising the ceiling to RESTRICTED is possible but never implicit,
            // and the resulting read is audited like any other.
            sensitivityCeiling: Type.Optional(Type.Enum(DocumentSensitivity)),
        }),
    },
}

const ListDocumentsRoute = {
    ...ReadSecurity,
    schema: { ...ReadSecurity.schema, params: IdParams },
}

const UpdateGovernanceRoute = {
    ...WriteSecurity,
    schema: {
        ...WriteSecurity.schema,
        params: DocumentParams,
        body: UpdateDocumentGovernanceRequest,
    },
}

const DeleteDocumentRoute = {
    ...WriteSecurity,
    schema: { ...WriteSecurity.schema, params: DocumentParams },
}

const ListAccessEventsRoute = {
    ...AuditSecurity,
    schema: { ...AuditSecurity.schema, querystring: ListAccessEventsRequest },
}

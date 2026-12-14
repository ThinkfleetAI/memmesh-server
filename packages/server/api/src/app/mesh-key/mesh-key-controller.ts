import { ProjectResourceType, securityAccess } from '@activepieces/server-shared'
import {
    ApId,
    CreateMeshKeyRequest,
    ListMeshKeysRequest,
    Permission,
    PrincipalType,
    SERVICE_KEY_SECURITY_OPENAPI,
} from '@activepieces/shared'
import { FastifyPluginAsyncTypebox, Type } from '@fastify/type-provider-typebox'

import { MemoryFeature } from '../chatbot/agent-memory/billing/memory-entitlements'
import { memoryQuotaService } from '../chatbot/agent-memory/billing/memory-quota.service'
import { meshKeyService } from './mesh-key-service'

const DEFAULT_LIST_LIMIT = 20

export const meshKeyController: FastifyPluginAsyncTypebox = async (app) => {
    /**
     * Issue a MeshKey. Deliberately NOT gated on any subscription feature.
     *
     * A MeshKey is a BUYER credential: it exists only to consume brains from the
     * marketplace (it grants no access to the holder's own memory — that's the
     * project MCP token, a different thing entirely). Gating it on
     * `memory.mesh_router` would mean a buyer who has paid a seller in full still
     * can't mint the key needed to use what they bought.
     *
     * What a key can actually REACH is governed per-brain, downstream: free
     * brains are open, paid brains require an active purchase. The key is just
     * identity — it is not, by itself, an entitlement to anything.
     */
    app.post('/', CreateMeshKeyRoute, async (req) => {
        return meshKeyService(req.log).create({
            projectId: req.projectId,
            displayName: req.body.displayName,
        })
    })

    app.get('/', ListMeshKeysRoute, async (req) => {
        return meshKeyService(req.log).list({
            projectId: req.projectId,
            cursorRequest: req.query.cursor ?? null,
            limit: req.query.limit ?? DEFAULT_LIST_LIMIT,
        })
    })

    app.delete('/:meshKeyId', RevokeMeshKeyRoute, async (req) => {
        return meshKeyService(req.log).revoke({
            id: req.params.meshKeyId,
            projectId: req.projectId,
        })
    })
}

const MeshKeyWriteSecurity = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.WRITE_BRAIN,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['mesh-key'],
        params: Type.Object({ projectId: ApId }),
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const CreateMeshKeyRoute = {
    ...MeshKeyWriteSecurity,
    schema: {
        ...MeshKeyWriteSecurity.schema,
        description: 'Issue a MeshKey. The plaintext value is returned only once.',
        body: CreateMeshKeyRequest,
    },
}

const ListMeshKeysRoute = {
    config: {
        security: securityAccess.project(
            [PrincipalType.USER, PrincipalType.SERVICE],
            Permission.READ_BRAIN,
            { type: ProjectResourceType.PARAM },
        ),
    },
    schema: {
        tags: ['mesh-key'],
        description: 'List this project\'s MeshKeys (hashes are never returned)',
        params: Type.Object({ projectId: ApId }),
        querystring: ListMeshKeysRequest,
        security: [SERVICE_KEY_SECURITY_OPENAPI],
    },
}

const RevokeMeshKeyRoute = {
    ...MeshKeyWriteSecurity,
    schema: {
        ...MeshKeyWriteSecurity.schema,
        description: 'Revoke a MeshKey',
        params: Type.Object({ projectId: ApId, meshKeyId: ApId }),
    },
}

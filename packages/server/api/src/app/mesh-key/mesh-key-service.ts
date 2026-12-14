import { createHash, randomBytes } from 'node:crypto'

import {
    ActivepiecesError,
    apId,
    ErrorCode,
    isNil,
    MESH_KEY_PREFIX,
    MeshKey,
    MeshKeyWithValue,
    Project,
    SeekPage,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../core/db/repo-factory'
import { buildPaginator } from '../helper/pagination/build-paginator'
import { paginationHelper } from '../helper/pagination/pagination-utils'
import { projectService } from '../project/project-service'
import { MeshKeyEntity } from './mesh-key-entity'

type MeshKeyRow = MeshKey & { project: Project, hashedValue: string }

export const meshKeyRepository = repoFactory<MeshKeyRow>(MeshKeyEntity)

/** 32 random bytes, base64url — ~256 bits of entropy behind the `mk_` prefix. */
function generateValue(): string {
    return `${MESH_KEY_PREFIX}${randomBytes(32).toString('base64url')}`
}

function hashValue(value: string): string {
    return createHash('sha256').update(value).digest('hex')
}

/** `mk_` + the first 6 chars of the secret — enough to identify a key in a list. */
function displayPrefix(value: string): string {
    return value.slice(0, MESH_KEY_PREFIX.length + 6)
}

/** Strip the hash (and the join) before anything leaves the server. */
function toApi(row: MeshKeyRow): MeshKey {
    return {
        id: row.id,
        created: row.created,
        updated: row.updated,
        projectId: row.projectId,
        displayName: row.displayName,
        prefix: row.prefix,
        lastUsedAt: row.lastUsedAt,
        revoked: row.revoked,
    }
}

/** Don't write to the DB on every single Router call just to touch lastUsedAt. */
const LAST_USED_THROTTLE_MS = 60_000

export type MeshKeyBuyer = {
    meshKeyId: string
    projectId: string
    platformId: string
}

export const meshKeyService = (log: FastifyBaseLogger) => ({
    /**
     * Issue a key. The plaintext is returned HERE AND NOWHERE ELSE — we persist
     * only its SHA-256 hash, so this response is the buyer's one chance to copy
     * it.
     */
    async create({ projectId, displayName }: { projectId: string, displayName: string }): Promise<MeshKeyWithValue> {
        const value = generateValue()
        const saved = await meshKeyRepository().save({
            id: apId(),
            projectId,
            displayName,
            prefix: displayPrefix(value),
            hashedValue: hashValue(value),
            lastUsedAt: null,
            revoked: false,
        })
        return { ...toApi(saved as MeshKeyRow), value }
    },

    async list({ projectId, cursorRequest, limit }: { projectId: string, cursorRequest: string | null, limit: number }): Promise<SeekPage<MeshKey>> {
        const decodedCursor = paginationHelper.decodeCursor(cursorRequest)
        const paginator = buildPaginator({
            entity: MeshKeyEntity,
            query: {
                limit,
                order: 'DESC',
                afterCursor: decodedCursor.nextCursor,
                beforeCursor: decodedCursor.previousCursor,
            },
        })
        const queryBuilder = meshKeyRepository()
            .createQueryBuilder('mesh_key')
            .where({ projectId })
        const { data, cursor } = await paginator.paginate(queryBuilder)
        return paginationHelper.createPage(data.map(toApi), cursor)
    },

    /** Revoke is a soft delete: the row stays so the key can't be re-minted. */
    async revoke({ id, projectId }: { id: string, projectId: string }): Promise<MeshKey> {
        const existing = await meshKeyRepository().findOneBy({ id, projectId })
        if (isNil(existing)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { entityType: 'mesh_key', entityId: id },
            })
        }
        await meshKeyRepository().update({ id, projectId }, { revoked: true })
        const updated = await meshKeyRepository().findOneBy({ id, projectId })
        return toApi(updated as MeshKeyRow)
    },

    /**
     * Resolve a presented key to its BUYER (runbook §13.4 step 1-2). This is
     * what makes a MeshKey different from the project MCP token: the buyer is
     * derived from the key itself, not asserted by a project id in the URL.
     * Returns null for unknown or revoked keys — the caller turns that into a
     * 401 without leaking which of the two it was.
     */
    async resolve(value: string): Promise<MeshKeyBuyer | null> {
        if (!value.startsWith(MESH_KEY_PREFIX)) {
            return null
        }
        const row = await meshKeyRepository().findOneBy({ hashedValue: hashValue(value) })
        if (isNil(row) || row.revoked) {
            return null
        }
        const staleBy = isNil(row.lastUsedAt)
            ? Infinity
            : Date.now() - new Date(row.lastUsedAt).getTime()
        if (staleBy > LAST_USED_THROTTLE_MS) {
            // Fire-and-forget: a failed bookkeeping write must not fail the call.
            void meshKeyRepository()
                .update({ id: row.id }, { lastUsedAt: new Date().toISOString() })
                .catch((err) => log.warn({ err, meshKeyId: row.id }, 'failed to touch mesh key lastUsedAt'))
        }
        const platformId = await projectService.getPlatformId(row.projectId)
        return { meshKeyId: row.id, projectId: row.projectId, platformId }
    },
})

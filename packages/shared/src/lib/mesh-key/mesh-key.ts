import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema, Nullable } from '../common'
import { ApId } from '../common/id-generator'

/**
 * A MeshKey is a BUYER's credential for consuming brains over the hosted Mesh
 * Router (runbook §13.4). It resolves to { buyer identity, set of entitled
 * brains } — which is what separates it from the project MCP token, which only
 * ever proved "I own this project".
 *
 * The plaintext value is shown EXACTLY ONCE, at creation. We persist only a
 * SHA-256 hash plus a short display prefix, so a leaked database row cannot be
 * replayed against the Router.
 */

export const MESH_KEY_PREFIX = 'mk_'

export const MeshKey = Type.Object({
    ...BaseModelSchema,
    // The buyer — the project the key bills and routes on behalf of.
    projectId: ApId,
    displayName: Type.String(),
    // First few chars of the plaintext value, for "which key is this?" in the UI.
    prefix: Type.String(),
    lastUsedAt: Nullable(Type.String()),
    revoked: Type.Boolean(),
})
export type MeshKey = Static<typeof MeshKey>

/** Returned once, at creation — the only time `value` ever leaves the server. */
export const MeshKeyWithValue = Type.Composite([
    MeshKey,
    Type.Object({ value: Type.String() }),
])
export type MeshKeyWithValue = Static<typeof MeshKeyWithValue>

export const CreateMeshKeyRequest = Type.Object({
    displayName: Type.String({ minLength: 1, maxLength: 100 }),
})
export type CreateMeshKeyRequest = Static<typeof CreateMeshKeyRequest>

export const ListMeshKeysRequest = Type.Object({
    limit: Type.Optional(Type.Number()),
    cursor: Type.Optional(Type.String()),
})
export type ListMeshKeysRequest = Static<typeof ListMeshKeysRequest>

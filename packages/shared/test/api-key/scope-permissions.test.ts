import {
    ApiKeyScope,
    Permission,
    permissionsForScopes,
} from '../../src'

describe('permissionsForScopes', () => {
    it('memory:read grants memory + brain READ (the registry is part of the memory product)', () => {
        const granted = permissionsForScopes([ApiKeyScope.MEMORY_READ])
        expect(granted).toContain(Permission.READ_MEMORY)
        expect(granted).toContain(Permission.READ_BRAIN)
    })

    it('memory:write grants memory + brain WRITE', () => {
        const granted = permissionsForScopes([ApiKeyScope.MEMORY_WRITE])
        expect(granted).toContain(Permission.WRITE_MEMORY)
        expect(granted).toContain(Permission.WRITE_BRAIN)
    })

    /**
     * Regression: a memory key used to expand to memory permissions ONLY, so
     * every brain call 403'd with "API key lacks required permission:
     * WRITE_BRAIN" — the brain registry (and the SDK's `tf.brains`) was
     * unreachable for any API-key caller.
     */
    it('a memory key can reach the brain registry end-to-end', () => {
        const granted = permissionsForScopes([
            ApiKeyScope.MEMORY_READ,
            ApiKeyScope.MEMORY_WRITE,
        ])
        // create/publish/delete (WRITE_BRAIN) and list/get (READ_BRAIN).
        expect(granted).toContain(Permission.WRITE_BRAIN)
        expect(granted).toContain(Permission.READ_BRAIN)
    })

    it('stays symmetric with memory: write alone does not grant read', () => {
        const granted = permissionsForScopes([ApiKeyScope.MEMORY_WRITE])
        expect(granted).not.toContain(Permission.READ_MEMORY)
        expect(granted).not.toContain(Permission.READ_BRAIN)
    })

    it('does not over-grant unrelated permissions', () => {
        const granted = permissionsForScopes([
            ApiKeyScope.MEMORY_READ,
            ApiKeyScope.MEMORY_WRITE,
        ])
        expect(granted).not.toContain(Permission.MANAGE_MEMORY_POLICY)
        expect(granted).not.toContain(Permission.WRITE_PROJECT)
        expect(granted).not.toContain(Permission.WRITE_FLOW)
    })

    it('passes through raw Permission values (legacy / platform-admin keys)', () => {
        expect(permissionsForScopes([Permission.READ_BRAIN])).toEqual([
            Permission.READ_BRAIN,
        ])
    })

    it('ignores unknown scopes and dedupes', () => {
        expect(permissionsForScopes(['not-a-scope'])).toEqual([])
        const granted = permissionsForScopes([
            ApiKeyScope.MEMORY_READ,
            ApiKeyScope.MEMORY_READ,
        ])
        expect(granted.filter((p) => p === Permission.READ_MEMORY)).toHaveLength(1)
    })

    it('engage scopes grant no Permission (gated by their own route checks)', () => {
        expect(permissionsForScopes([ApiKeyScope.CONTACTS_READ])).toEqual([])
    })

    // Standalone brain + governance scopes (surfaced as their own toggles in the
    // console): brain scopes grant ONLY the brain permission — for a key that
    // needs the registry without full memory access — and policy:manage grants
    // only the Steward console permission.
    it('brain:read grants READ_BRAIN only (no memory)', () => {
        const granted = permissionsForScopes([ApiKeyScope.BRAIN_READ])
        expect(granted).toEqual([Permission.READ_BRAIN])
    })

    it('brain:write grants WRITE_BRAIN only (no memory)', () => {
        const granted = permissionsForScopes([ApiKeyScope.BRAIN_WRITE])
        expect(granted).toEqual([Permission.WRITE_BRAIN])
    })

    it('policy:manage grants MANAGE_MEMORY_POLICY only', () => {
        const granted = permissionsForScopes([ApiKeyScope.POLICY_MANAGE])
        expect(granted).toEqual([Permission.MANAGE_MEMORY_POLICY])
    })

    it('a brain-only key can reach the registry without memory permissions', () => {
        const granted = permissionsForScopes([ApiKeyScope.BRAIN_READ, ApiKeyScope.BRAIN_WRITE])
        expect(granted).toContain(Permission.READ_BRAIN)
        expect(granted).toContain(Permission.WRITE_BRAIN)
        expect(granted).not.toContain(Permission.READ_MEMORY)
        expect(granted).not.toContain(Permission.WRITE_MEMORY)
    })
})

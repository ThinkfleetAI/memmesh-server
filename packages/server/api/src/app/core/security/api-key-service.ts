import { ActivepiecesError, ErrorCode, SeekPage } from '@activepieces/shared'

export const apiKeyService = {
    async add(_params: unknown): Promise<never> {
        throw new ActivepiecesError({
            code: ErrorCode.ENTITY_NOT_FOUND,
            params: { message: 'API keys are not available' },
        })
    },
    async getByValue(_key: string): Promise<null> {
        return null
    },
    async list(_params: unknown): Promise<SeekPage<never>> {
        return { data: [], next: null, previous: null }
    },
    async delete(_params: unknown): Promise<void> {
        return
    },
}

export function generateApiKey() {
    return {
        secret: '',
        secretHashed: '',
        secretTruncated: '',
    }
}

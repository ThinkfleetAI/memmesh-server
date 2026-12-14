import { ActivepiecesError, ApEdition, ErrorCode, isNil, Principal, PrincipalType } from '@activepieces/shared'
import { nanoid } from 'nanoid'
import { accessTokenManager } from '../../../../authentication/lib/access-token-manager'
import { apiKeyService } from '../../api-key-service'
import { floByteApiKeyService } from '../../../../flobyte/api-keys/api-key.service'
import { system } from '../../../../helper/system/system'

export const authenticateOrThrow = async (rawToken: string | null): Promise<Principal> => {
    if (!isNil(rawToken) && rawToken.startsWith('Bearer sk-')) {
        const trimBearerPrefix = rawToken.replace('Bearer ', '')
        return createPrincipalForApiKey(trimBearerPrefix)
    }
    if (!isNil(rawToken) && rawToken.startsWith('Bearer ')) {
        const trimBearerPrefix = rawToken.replace('Bearer ', '')
        return accessTokenManager.verifyPrincipal(trimBearerPrefix)
    }
    return {
        id: nanoid(),
        type: PrincipalType.UNKNOWN,
    }
}


async function createPrincipalForApiKey(apiKeyValue: string): Promise<Principal> {
    const edition = system.getEdition()
    const apiKey = edition === ApEdition.FLOBYTE
        ? await floByteApiKeyService.getByValue(apiKeyValue)
        : await apiKeyService.getByValue(apiKeyValue)

    if (isNil(apiKey)) {
        throw new ActivepiecesError({
            code: ErrorCode.AUTHENTICATION,
            params: {
                message: 'invalid api key',
            },
        })
    }
    return {
        id: apiKey.id,
        type: PrincipalType.SERVICE,
        platform: {
            id: apiKey.platformId,
        },
        createdByUserId: apiKey.createdByUserId ?? undefined,
    }
}


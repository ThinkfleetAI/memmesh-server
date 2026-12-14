import { AddSigningKeyResponse, apId, ActivepiecesError, ErrorCode, isNil, KeyAlgorithm, SeekPage, SigningKey } from '@activepieces/shared'
import { generateKeyPairSync } from 'crypto'
import { repoFactory } from '../../core/db/repo-factory'
import { FloByteSigningKeyEntity } from './signing-key.entity'
import { emitFloByteEvent } from '../audit-logs/flobyte-event-bus'
import { FloByteEventName } from '@activepieces/shared'

export const floByteSigningKeyRepo = repoFactory<SigningKey>(FloByteSigningKeyEntity)

export const floByteSigningKeyService = {
    async add({ platformId, displayName, userEmail }: AddParams): Promise<AddSigningKeyResponse> {
        const { publicKey, privateKey } = generateKeyPairSync('rsa', {
            modulusLength: 4096,
            publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
            privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
        })

        const saved = await floByteSigningKeyRepo().save({
            id: apId(),
            platformId,
            displayName,
            publicKey,
            algorithm: KeyAlgorithm.RSA,
        })

        emitFloByteEvent({
            name: FloByteEventName.SIGNING_KEY_CREATED,
            platformId,
            userEmail,
            data: { displayName },
        })

        return { ...saved, privateKey }
    },

    async list({ platformId }: ListParams): Promise<SeekPage<SigningKey>> {
        const data = await floByteSigningKeyRepo().findBy({ platformId })
        return { data, next: null, previous: null }
    },

    async get({ id }: GetParams): Promise<SigningKey | null> {
        return floByteSigningKeyRepo().findOneBy({ id })
    },

    async delete({ platformId, id, userEmail }: DeleteParams): Promise<void> {
        const key = await floByteSigningKeyRepo().findOneBy({ platformId, id })
        if (isNil(key)) {
            throw new ActivepiecesError({
                code: ErrorCode.ENTITY_NOT_FOUND,
                params: { message: `signing key with id ${id} not found` },
            })
        }
        await floByteSigningKeyRepo().delete({ platformId, id })
        emitFloByteEvent({
            name: FloByteEventName.SIGNING_KEY_DELETED,
            platformId,
            userEmail,
            data: { displayName: key.displayName },
        })
    },
}

type AddParams = {
    platformId: string
    displayName: string
    userEmail?: string
}

type ListParams = {
    platformId: string
}

type GetParams = {
    id: string
}

type DeleteParams = {
    id: string
    platformId: string
    userEmail?: string
}

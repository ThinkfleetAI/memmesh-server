import {
    apId,
    BrainConnectorSource,
    ConnectorSourceStatus,
    CreateConnectorSourceRequest,
    isNil,
    MemoryItemSource,
    SecretRef,
} from '@activepieces/shared'
import { EncryptedObject } from '../helper/encryption'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../core/db/repo-factory'
import { agentMemoryService } from '../chatbot/agent-memory/agent-memory-item-service'
import { ConnectorSource } from '../chatbot/agent-memory/connector-source'
import { ConnectorSecret, runHttpSource } from '../chatbot/agent-memory/connector-http'
import { memoryClient } from '../memory-client'
import { resolveSecret } from '../secret/secret-provider'
import { brainService } from './brain-service'
import { BrainConnectorSourceEntity } from './brain-connector-source-entity'

type SourceRow = BrainConnectorSource & { spec: unknown, connectionId: string | null }
const sourceRepo = repoFactory<SourceRow>(BrainConnectorSourceEntity)

// The spec is a ConnectorSource with an optional secretRef the refresh resolves.
type StoredSpec = ConnectorSource & { secretRef?: SecretRef }

export type RefreshReport = { facts: number, observations: number, nextCursor?: string }

export const brainConnectorSourceService = (log: FastifyBaseLogger) => ({
    async create({ projectId, brainId, request }: {
        projectId: string
        brainId: string
        request: CreateConnectorSourceRequest
    }): Promise<BrainConnectorSource> {
        // The brain must exist and belong to this project.
        await brainService(log).getOneOrThrow({ id: brainId, projectId })
        const row = await sourceRepo().save({
            id: apId(),
            projectId,
            brainId,
            name: request.name,
            sourceType: request.sourceType,
            spec: request.spec,
            connectionId: request.connectionId ?? null,
            status: ConnectorSourceStatus.ACTIVE,
            lastRefreshAt: null,
            lastCursor: null,
            lastError: null,
        } as SourceRow)
        return toDto(row)
    },

    async list({ projectId, brainId }: { projectId: string, brainId: string }): Promise<BrainConnectorSource[]> {
        const rows = await sourceRepo().findBy({ projectId, brainId })
        return rows.map(toDto)
    },

    async getOrThrow({ projectId, id }: { projectId: string, id: string }): Promise<SourceRow> {
        const row = await sourceRepo().findOneBy({ projectId, id })
        if (isNil(row)) throw new Error(`connector source ${id} not found`)
        return row
    },

    async delete({ projectId, id }: { projectId: string, id: string }): Promise<void> {
        await sourceRepo().delete({ projectId, id })
    },

    /**
     * Pull the source once and ingest into the brain's memory (§11.4). Resolves
     * the credential via the secrets manager, runs the http fetch, maps to
     * memory, and writes facts (tagged with the brain's id) + typed observations.
     * Records refresh bookkeeping; on failure marks the source ERROR (fail-soft
     * for the caller). MCP sources are Phase B.
     */
    async refresh({ projectId, platformId, id }: {
        projectId: string
        platformId: string
        id: string
    }): Promise<RefreshReport> {
        const src = await this.getOrThrow({ projectId, id })
        try {
            if (src.sourceType !== 'http') {
                throw new Error(`refresh for sourceType '${src.sourceType}' is not supported yet (Phase B)`)
            }
            const spec = src.spec as StoredSpec

            // Resolve the credential from the secrets manager, if the source has one.
            let secret: ConnectorSecret | undefined
            if (spec.secretRef) {
                secret = await resolveSecret(log, { secretRef: spec.secretRef, platformId })
            }

            const mapped = await runHttpSource(spec, { secret, sinceCursor: src.lastCursor ?? undefined })

            // Facts → memory, each tagged with the brain it belongs to.
            for (const f of mapped.facts) {
                await agentMemoryService(log).create({
                    projectId,
                    platformId,
                    request: {
                        type: f.type,
                        content: f.content,
                        category: f.category,
                        importance: f.importance,
                        source: MemoryItemSource.OBSERVATIONAL,
                        scope: f.scope,
                        metadata: f.metadata,
                        validFrom: f.validFrom,
                        brainId: src.brainId,
                    },
                })
            }

            // Numeric observations → the typed-observation store (feeds predict).
            if (mapped.observations.length > 0) {
                await memoryClient.saveTypedObservations(
                    {
                        platformId,
                        projectId,
                        observations: mapped.observations.map((o) => ({
                            id: apId(),
                            platformId,
                            projectId,
                            attributeKey: o.attributeKey,
                            subjectKind: o.subjectKind,
                            subjectExternalId: o.subjectExternalId,
                            valueNumeric: o.valueNumeric,
                            valueText: undefined,
                            valueBool: undefined,
                            valueTs: undefined,
                            observedAt: o.observedAt ?? new Date().toISOString(),
                            source: 'connector',
                            trust: undefined,
                            qualityScore: undefined,
                            status: undefined,
                        })),
                    },
                    { platformId, projectId },
                )
            }

            await sourceRepo().update({ id, projectId }, {
                lastRefreshAt: new Date().toISOString(),
                lastCursor: mapped.nextCursor ?? src.lastCursor,
                status: ConnectorSourceStatus.ACTIVE,
                lastError: null,
            })
            log.info({ sourceId: id, brainId: src.brainId, facts: mapped.facts.length, observations: mapped.observations.length }, 'connector refresh ok')
            return { facts: mapped.facts.length, observations: mapped.observations.length, nextCursor: mapped.nextCursor }
        }
        catch (err) {
            const message = (err as Error).message
            await sourceRepo().update({ id, projectId }, { status: ConnectorSourceStatus.ERROR, lastError: message })
            log.warn({ sourceId: id, err }, 'connector refresh failed')
            throw err
        }
    },
})

function toDto(row: SourceRow): BrainConnectorSource {
    // Never leak stored credentials; connectionId is a reference, safe to return.
    const { ...dto } = row as SourceRow & { ciphertext?: EncryptedObject }
    delete (dto as { ciphertext?: unknown }).ciphertext
    return dto
}

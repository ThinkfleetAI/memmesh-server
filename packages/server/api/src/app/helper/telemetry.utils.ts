import { ProjectId, TelemetryEvent, User, UserId, UserIdentity } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'

export const telemetry = (_log: FastifyBaseLogger) => ({
    async identify(_user: User, _identity: UserIdentity, _projectId: ProjectId): Promise<void> {
        return
    },
    async trackPlatform(_platformId: ProjectId, _event: TelemetryEvent): Promise<void> {
        return
    },
    async trackProject(_projectId: ProjectId, _event: TelemetryEvent): Promise<void> {
        return
    },
    isEnabled: () => false,
    async trackUser(_userId: UserId, _event: TelemetryEvent): Promise<void> {
        return
    },
})

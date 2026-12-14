import { apDayjs } from '@activepieces/server-shared'
import {
    ActivepiecesError,
    apId,
    CreateScheduledTaskRequest,
    ErrorCode,
    isNil,
    ScheduledTask,
    SystemAction,
    UpdateScheduledTaskRequest,
} from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { repoFactory } from '../core/db/repo-factory'
import { SystemJobName } from '../helper/system-jobs/common'
import { systemJobsSchedule } from '../helper/system-jobs/system-job'
import { ScheduledTaskEntity } from './scheduled-task-entity'

const scheduledTaskRepo = repoFactory(ScheduledTaskEntity)

export const scheduledTaskService = (log: FastifyBaseLogger) => ({
    async create(params: {
        projectId: string
        request: CreateScheduledTaskRequest
        createdById?: string | null
    }): Promise<ScheduledTask> {
        const { projectId, request, createdById } = params
        const id = apId()

        const task = await scheduledTaskRepo().save({
            id,
            projectId,
            name: request.name,
            description: request.description ?? null,
            taskPrompt: request.taskPrompt,
            cronExpression: request.cronExpression,
            timezone: request.timezone ?? null,
            personaId: request.personaId ?? null,
            enabled: request.enabled ?? true,
            createdById: createdById ?? null,
            chatbotId: null,
            lastRunAt: null,
            nextRunAt: null,
            isSystem: false,
            systemAction: null,
        })

        if (task.enabled) {
            await this.upsertBullMQJob(task)
        }

        log.info({ taskId: id, name: request.name, timezone: task.timezone }, 'Scheduled task created')
        return task
    },

    async update(params: {
        id: string
        projectId: string
        request: UpdateScheduledTaskRequest
    }): Promise<ScheduledTask> {
        const { id, projectId, request } = params

        const existing = await scheduledTaskRepo().findOneByOrFail({ id, projectId })

        if (existing.isSystem) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'System tasks cannot be modified' },
            })
        }

        const updates: Partial<ScheduledTask> = {}
        if (!isNil(request.name)) updates.name = request.name
        if (request.description !== undefined) updates.description = request.description ?? null
        if (!isNil(request.taskPrompt)) updates.taskPrompt = request.taskPrompt
        if (!isNil(request.cronExpression)) updates.cronExpression = request.cronExpression
        if (!isNil(request.timezone)) updates.timezone = request.timezone
        if (!isNil(request.personaId)) updates.personaId = request.personaId
        if (!isNil(request.enabled)) updates.enabled = request.enabled

        await scheduledTaskRepo().update(id, updates)

        const updated = await scheduledTaskRepo().findOneByOrFail({ id })

        // Re-sync BullMQ job if cron, timezone, or enabled changed
        const cronChanged = !isNil(request.cronExpression) && request.cronExpression !== existing.cronExpression
        const timezoneChanged = !isNil(request.timezone) && request.timezone !== existing.timezone
        const enabledChanged = !isNil(request.enabled) && request.enabled !== existing.enabled

        if (cronChanged || timezoneChanged || enabledChanged) {
            if (updated.enabled) {
                await this.upsertBullMQJob(updated)
            } else {
                await this.removeBullMQJob(updated.id)
            }
        }

        log.info({ taskId: id }, 'Scheduled task updated')
        return updated
    },

    async delete(params: { id: string, projectId: string }): Promise<void> {
        const { id, projectId } = params

        const existing = await scheduledTaskRepo().findOneByOrFail({ id, projectId })
        if (existing.isSystem) {
            throw new ActivepiecesError({
                code: ErrorCode.VALIDATION,
                params: { message: 'System tasks cannot be deleted' },
            })
        }

        await this.removeBullMQJob(id)
        await scheduledTaskRepo().delete({ id, projectId })
        log.info({ taskId: id }, 'Scheduled task deleted')
    },

    async list(projectId: string): Promise<ScheduledTask[]> {
        return scheduledTaskRepo().find({
            where: { projectId },
            order: { created: 'DESC' },
        })
    },

    async getOne(id: string): Promise<ScheduledTask | null> {
        return scheduledTaskRepo().findOneBy({ id })
    },

    async getOneOrThrow(id: string): Promise<ScheduledTask> {
        return scheduledTaskRepo().findOneByOrFail({ id })
    },

    async updateLastRunAt(id: string): Promise<void> {
        await scheduledTaskRepo().update(id, {
            lastRunAt: new Date().toISOString(),
        })
    },

    async ensureSystemTasks(projectId: string): Promise<void> {
        const existing = await scheduledTaskRepo().findOneBy({
            projectId,
            isSystem: true,
            systemAction: SystemAction.CONNECTION_REFRESH,
        })
        if (!isNil(existing)) return

        const id = apId()
        const task = await scheduledTaskRepo().save({
            id,
            projectId,
            chatbotId: null,
            personaId: null,
            name: 'Connection Health Check',
            description: 'Automatically refreshes OAuth2 connection tokens to prevent expiration.',
            taskPrompt: 'system:connection-refresh',
            cronExpression: '0 */6 * * *',
            timezone: null,
            enabled: true,
            lastRunAt: null,
            nextRunAt: null,
            createdById: null,
            isSystem: true,
            systemAction: SystemAction.CONNECTION_REFRESH,
        })

        await this.upsertBullMQJob(task)
        log.info({ projectId, taskId: id }, 'System connection refresh task created')
    },

    async upsertBullMQJob(task: ScheduledTask): Promise<void> {
        await systemJobsSchedule(log).upsertJob({
            job: {
                name: SystemJobName.SCHEDULED_TASK,
                data: {
                    scheduledTaskId: task.id,
                    projectId: task.projectId,
                },
                jobId: `scheduled-task-${task.id}`,
            },
            schedule: {
                type: 'repeated',
                cron: task.cronExpression,
                timezone: task.timezone ?? undefined,
            },
        })
    },

    async removeBullMQJob(taskId: string): Promise<void> {
        try {
            await systemJobsSchedule(log).upsertJob({
                job: {
                    name: SystemJobName.SCHEDULED_TASK,
                    data: {
                        scheduledTaskId: taskId,
                        projectId: '',
                    },
                    jobId: `scheduled-task-${taskId}`,
                },
                schedule: {
                    type: 'one-time',
                    date: apDayjs().add(100, 'years'),
                },
            })
        }
        catch (err) {
            log.warn({ err, taskId }, 'Failed to remove BullMQ scheduled task job')
        }
    },

    async initAllSchedules(): Promise<void> {
        const enabledTasks = await scheduledTaskRepo().find({
            where: { enabled: true },
        })
        for (const task of enabledTasks) {
            try {
                await this.upsertBullMQJob(task)
            }
            catch (err) {
                log.warn({ err, taskId: task.id }, 'Failed to init schedule for task')
            }
        }
        log.info({ count: enabledTasks.length }, 'Initialized scheduled task jobs')
        // No system-task backfill in the memory product — connection-
        // refresh tasks are gone (no connections), and the Postgres
        // ensure_location_id trigger blocks blind inserts now that the
        // locations module is stripped.
    },
})

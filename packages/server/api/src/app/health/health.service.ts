import { systemUsage } from '@activepieces/server-shared'
import { GetSystemHealthChecksResponse } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { databaseConnection } from '../database/database-connection'
import { systemJobsSchedule } from '../helper/system-jobs/system-job'

export const healthStatusService = (log: FastifyBaseLogger) => ({
    checkDatabaseHealth: async (): Promise<boolean> => {
        try {
            const connection = databaseConnection()
            if (!connection.isInitialized) {
                return false
            }
            await connection.query('SELECT 1')
            return true
        }
        catch (error) {
            log.warn({ error }, 'Database health check failed')
            return false
        }
    },
    isHealthy: async (): Promise<boolean> => {
        const databaseHealthy = await healthStatusService(log).checkDatabaseHealth()
        const systemJobWorkerRunning = systemJobsSchedule(log).isWorkerRunning()
        if (!systemJobWorkerRunning) {
            log.error('Health check failed: SystemJob BullMQ worker is not running')
            return false
        }
        return databaseHealthy
    },
    getSystemHealthChecks: async (): Promise<GetSystemHealthChecksResponse> => {
        const databaseHealthy = await healthStatusService(log).checkDatabaseHealth()

        // In containerized (K8s) environments, the process sees cgroup limits, not node resources.
        // Use lower thresholds that match typical pod resource requests.
        let cpuOk = true
        let ramOk = true
        let diskOk = true

        try {
            cpuOk = await systemUsage.getCpuCores() >= 0.5 // Half a core minimum (containers share CPUs)
        }
        catch {
            cpuOk = true // Can't check — assume ok
        }

        try {
            const mem = await systemUsage.getContainerMemoryUsage()
            ramOk = mem.totalRamInBytes > gigaBytes(1) // 1GB minimum for the API container
        }
        catch {
            ramOk = true
        }

        try {
            const disk = await systemUsage.getDiskInfo()
            diskOk = disk.total > gigaBytes(10) // 10GB minimum (containers have overlay fs)
        }
        catch {
            diskOk = true
        }

        return {
            cpu: cpuOk,
            disk: diskOk,
            ram: ramOk,
            database: databaseHealthy,
        }
    },
})

const gigaBytes = (value: number) => value * 1024 * 1024 * 1024
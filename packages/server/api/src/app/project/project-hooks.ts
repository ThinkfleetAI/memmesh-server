import { Project } from '@activepieces/shared'
import { hooksFactory } from '../helper/hooks-factory'
import { scheduledTaskService } from '../scheduled-task/scheduled-task-service'

export type ProjectHooks = {
    postCreate(project: Project): Promise<void>
}

export const projectHooks = hooksFactory.create<ProjectHooks>(log => ({
    postCreate: async (project: Project) => {
        await scheduledTaskService(log).ensureSystemTasks(project.id)
    },
}))
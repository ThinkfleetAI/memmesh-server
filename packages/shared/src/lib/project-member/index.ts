import { Static, Type } from '@sinclair/typebox'
import { BaseModelSchema } from '../common/base-model'
import { ApId } from '../common/id-generator'
import { ProjectMetaData } from '../project/project'
import { ProjectRole } from '../project-role/project-role'
import { UserWithMetaInformation } from '../user/user'

export const ProjectMember = Type.Object({
    ...BaseModelSchema,
    platformId: ApId,
    userId: ApId,
    projectId: Type.String(),
    projectRoleId: ApId,
})

export type ProjectMember = Static<typeof ProjectMember>
export type ProjectMemberId = string

export const ProjectMemberWithUser = Type.Composite([
    ProjectMember,
    Type.Object({
        user: UserWithMetaInformation,
        projectRole: ProjectRole,
        project: ProjectMetaData,
    }),
])

export type ProjectMemberWithUser = Static<typeof ProjectMemberWithUser>

export const ListProjectMembersRequestQuery = Type.Object({
    projectId: Type.String(),
    projectRoleId: Type.Optional(Type.String()),
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number()),
})
export type ListProjectMembersRequestQuery = Static<typeof ListProjectMembersRequestQuery>

export const UpdateProjectMemberRoleRequestBody = Type.Object({
    role: Type.String(),
})
export type UpdateProjectMemberRoleRequestBody = Static<typeof UpdateProjectMemberRoleRequestBody>

export const GetCurrentProjectMemberRoleQuery = Type.Object({
    projectId: Type.String(),
})
export type GetCurrentProjectMemberRoleQuery = Static<typeof GetCurrentProjectMemberRoleQuery>

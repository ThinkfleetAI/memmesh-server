import { Static, Type } from '@sinclair/typebox'
import { RoleType, SAFE_STRING_PATTERN } from '../common'

export const CreateProjectRoleRequestBody = Type.Object({
    name: Type.String({
        pattern: SAFE_STRING_PATTERN,
    }),
    permissions: Type.Array(Type.String()),
    type: Type.Enum(RoleType),
    monthlyAiBudgetCents: Type.Optional(Type.Number()),
})

export type CreateProjectRoleRequestBody = Static<typeof CreateProjectRoleRequestBody>

export const UpdateProjectRoleRequestBody = Type.Object({
    name: Type.Optional(Type.String({
        pattern: SAFE_STRING_PATTERN,
    })),
    permissions: Type.Optional(Type.Array(Type.String())),
    monthlyAiBudgetCents: Type.Optional(Type.Union([Type.Number(), Type.Null()])),
})

export type UpdateProjectRoleRequestBody = Static<typeof UpdateProjectRoleRequestBody>

export const ListProjectMembersForProjectRoleRequestQuery = Type.Object({
    cursor: Type.Optional(Type.String()),
    limit: Type.Optional(Type.Number()),
})

export type ListProjectMembersForProjectRoleRequestQuery = Static<typeof ListProjectMembersForProjectRoleRequestQuery>


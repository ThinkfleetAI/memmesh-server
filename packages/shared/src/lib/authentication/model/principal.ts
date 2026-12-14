import { ApId } from '../../common/id-generator'
import { PlatformId } from '../../platform'
import { ProjectId } from '../../project'
import { PrincipalType } from './principal-type'

export type WorkerPrincipal = {
    id: ApId
    type: PrincipalType.WORKER
}

export type AnnonymousPrincipal = {
    id: ApId
    type: PrincipalType.UNKNOWN
}

export type ServicePrincipal = {
    id: ApId
    type: PrincipalType.SERVICE
    platform: {
        id: ApId
    }
    /** The userId of the person who created this API key (if tracked). */
    createdByUserId?: ApId
}

export type UserPrincipal = {
    id: ApId
    type: PrincipalType.USER
    platform: {
        id: ApId
    }
    tokenVersion?: string
    isSuperAdmin?: boolean
    /** When set, this session is a super-admin acting AS user `id`; the value
     * is the admin's user id. Propagated to the memory engine as
     * `x-impersonator-id` so audit rows attribute the real actor
     * (`impersonatedBy`). Absent for ordinary sessions. */
    impersonatedBy?: ApId
}

export type EnginePrincipal = {
    id: ApId
    type: PrincipalType.ENGINE
    projectId: ProjectId
    platform: {
        id: PlatformId
    }
}

export type PrincipalForType<T extends PrincipalType> = Extract<Principal, { type: T }>

export type PrincipalForTypes<R extends readonly PrincipalType[]> = PrincipalForType<R[number]>

export type Principal =
    | WorkerPrincipal
    | AnnonymousPrincipal
    | ServicePrincipal
    | UserPrincipal
    | EnginePrincipal

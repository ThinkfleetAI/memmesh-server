import { ChatbotType } from '../chatbot/chatbot'

export type FloByteAdminPlatformSummary = {
    id: string
    name: string
    /** Stripe / local billing plan name (flobyte_platform_plan.plan). */
    plan: string | null
    /** Lago plan_code (platform_license_state.planTier), synced from the Lago
     *  subscription webhook. Null if the platform has no license-state row. */
    lagoPlan: string | null
    userCount: number
    projectCount: number
    memoryItemCount: number
    created: string
}

export type FloByteAdminPlatformDetail = {
    id: string
    name: string
    created: string
    updated: string
    plan: string | null
    lagoPlan: string | null
    userCount: number
    projectCount: number
    memoryItemCount: number
    users: FloByteAdminUserSummary[]
    projects: FloByteAdminProjectSummary[]
}

export type FloByteAdminUserSummary = {
    id: string
    email: string
    firstName: string
    lastName: string
    platformRole: string
    status: string
    created: string
}

export type FloByteAdminProjectSummary = {
    id: string
    displayName: string
    type: string
    created: string
    memoryItemCount: number
}

export type FloByteAdminChatbotSummary = {
    id: string
    name: string
    type: ChatbotType
    status: string
    projectId: string
    projectName: string
    created: string
}

export type FloByteAdminImpersonateRequest = {
    userId: string
}

export type FloByteAdminImpersonateResponse = {
    token: string
    projectId: string
    platformId: string
}

export enum OrgPositionStatus {
    ACTIVE = 'active',
    PAUSED = 'paused',
    VACANT = 'vacant',
}

export enum PositionAssigneeType {
    AGENT = 'agent',
    HUMAN = 'human',
}

export enum GoalLevel {
    COMPANY = 'company',
    DEPARTMENT = 'department',
    TEAM = 'team',
    TASK = 'task',
}

export enum GoalStatus {
    PLANNED = 'planned',
    ACTIVE = 'active',
    ACHIEVED = 'achieved',
    CANCELLED = 'cancelled',
}

/**
 * Controls what autonomous agents are allowed to do.
 * Can be set globally (org settings) and per-position.
 *
 * GOVERNANCE RULE: A position's effective autonomy can never exceed
 * its parent's level or the org-wide ceiling. Only a human can grant
 * trusted_autonomy — agents/decomposition cannot escalate.
 */
export enum AutonomyLevel {
    /** Read, search, analyze, create internal docs only */
    RESEARCH_ONLY = 'research_only',
    /** Level 1 + draft external communications (saved for review) */
    DRAFT_AND_PROPOSE = 'draft_and_propose',
    /** Level 2 + queue external actions for human approval before executing */
    SEND_WITH_APPROVAL = 'send_with_approval',
    /** Full tool access with audit trail — external actions execute immediately */
    TRUSTED_AUTONOMY = 'trusted_autonomy',
}

/**
 * Ordered from most restrictive (0) to least restrictive (3).
 * Used to compare and cap autonomy levels in the hierarchy.
 */
const AUTONOMY_RANK: Record<AutonomyLevel, number> = {
    [AutonomyLevel.RESEARCH_ONLY]: 0,
    [AutonomyLevel.DRAFT_AND_PROPOSE]: 1,
    [AutonomyLevel.SEND_WITH_APPROVAL]: 2,
    [AutonomyLevel.TRUSTED_AUTONOMY]: 3,
}

/** Returns the more restrictive of two autonomy levels. */
export function capAutonomyLevel(requested: AutonomyLevel, ceiling: AutonomyLevel): AutonomyLevel {
    return AUTONOMY_RANK[requested] <= AUTONOMY_RANK[ceiling] ? requested : ceiling
}

/** Returns true if `level` is more permissive than `ceiling`. */
export function exceedsAutonomy(level: AutonomyLevel, ceiling: AutonomyLevel): boolean {
    return AUTONOMY_RANK[level] > AUTONOMY_RANK[ceiling]
}

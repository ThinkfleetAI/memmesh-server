export enum OrgProjectStatus {
    ACTIVE = 'active',
    PAUSED = 'paused',
    COMPLETED = 'completed',
    ARCHIVED = 'archived',
}

/**
 * Discriminates how a project came into existence and how it should be
 * fed work going forward. DAILY_OPS projects are seeded on position
 * creation and continuously refilled by the daily-ops planner; GOAL_DRIVEN
 * projects are spawned per goal during decomposition and finish when the
 * goal is done. CUSTOM is reserved for human-created boards.
 */
export enum OrgProjectKind {
    DAILY_OPS = 'daily_ops',
    GOAL_DRIVEN = 'goal_driven',
    CUSTOM = 'custom',
}

/**
 * Outcome of a stage-gated transition attempt. Tasks can only move to a
 * downstream column when the receiving column's owner agent verifies the
 * task's deliverables against the column's acceptance criteria.
 */
export enum TransitionDecision {
    ACCEPTED = 'accepted',
    REJECTED = 'rejected',
    SKIPPED = 'skipped',
}

export enum OrgProjectTaskPriority {
    CRITICAL = 'critical',
    HIGH = 'high',
    MEDIUM = 'medium',
    LOW = 'low',
}

export enum OrgProjectTaskStatus {
    OPEN = 'open',
    IN_PROGRESS = 'in_progress',
    REVIEW = 'review',
    DONE = 'done',
    BLOCKED = 'blocked',
}

export enum IntegrationProvider {
    JIRA = 'jira',
    GITHUB = 'github',
    GITLAB = 'gitlab',
    AZURE_DEVOPS = 'azure-devops',
    LINEAR = 'linear',
    CUSTOM = 'custom',
}

export enum RepositoryProvider {
    GITHUB = 'github',
    GITLAB = 'gitlab',
    BITBUCKET = 'bitbucket',
    AZURE_DEVOPS = 'azure-devops',
    CUSTOM = 'custom',
}

export enum OrgSyncDirection {
    INBOUND = 'inbound',
    OUTBOUND = 'outbound',
    BIDIRECTIONAL = 'bidirectional',
}

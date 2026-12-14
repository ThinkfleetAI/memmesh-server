export type BeforeToolSelectionContext = {
    chatbotId: string
    message: string
    projectId: string
    platformId: string
}

export type AfterToolSelectionContext = {
    selectedToolNames: string[]
    message: string
    projectId: string
    platformId: string
    addTools?: string[]
    removeTools?: string[]
}

export type BeforeSystemPromptContext = {
    chatbotId: string
    message: string
    toolCount: number
    projectId: string
    platformId: string
    promptSections: string[]
}

export type AfterSystemPromptContext = {
    systemPrompt: string
    chatbotId: string
    projectId: string
    platformId: string
    updatedPrompt?: string
}

export type BeforeToolExecutionContext = {
    toolName: string
    args: Record<string, unknown>
    chatbotId: string
    projectId: string
    platformId: string
    skipExecution?: boolean
    overrideResult?: string
}

export type AfterToolExecutionContext = {
    toolName: string
    args: Record<string, unknown>
    result: string
    durationMs: number
    success: boolean
    chatbotId: string
    projectId: string
    platformId: string
    updatedResult?: string
}

export type BeforeResponseContext = {
    response: string
    stepCount: number
    message: string
    chatbotId: string
    projectId: string
    platformId: string
    updatedResponse?: string
}

export type AfterResponseContext = {
    response: string
    sessionId: string
    chatbotId: string
    projectId: string
    platformId: string
}

export type BeforeMemoryExtractionContext = {
    userMessage: string
    assistantResponse: string
    chatbotId: string
    projectId: string
    platformId: string
    skipBuiltIn: boolean
}

export type OnErrorContext = {
    error: string
    chatbotId: string
    sessionId: string
    projectId: string
    platformId: string
    handled: boolean
    overrideMessage?: string
}

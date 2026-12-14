export enum RuntimeAgentTool {
    CLAUDE_CODE = 'claude-code',
    OPENCLAW = 'openclaw',
    CODEX = 'codex',
    COPILOT = 'copilot',
    CURSOR = 'cursor',
    WINDSURF = 'windsurf',
    CUSTOM = 'custom',
}

export enum AgentConnectionType {
    MCP = 'mcp',
    DESKTOP_RUNNER = 'desktop-runner',
    WEBSOCKET = 'websocket',
}

export enum AgentConnectionStatus {
    ONLINE = 'online',
    OFFLINE = 'offline',
    BUSY = 'busy',
}

export enum RuntimeType {
    DESKTOP = 'desktop',
    SANDBOX = 'sandbox',
    STATELESS = 'stateless',
}

export enum FallbackStrategy {
    SANDBOX = 'sandbox',
    STATELESS = 'stateless',
    NONE = 'none',
}

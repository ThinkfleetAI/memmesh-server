export enum ActivityCategory {
    BROWSER = 'browser',
    TERMINAL = 'terminal',
    CODE = 'code',
    DOCUMENT = 'document',
    CHART = 'chart',
    KNOWLEDGE = 'knowledge',
    EMAIL = 'email',
    CALENDAR = 'calendar',
    MEMORY = 'memory',
    DATABASE = 'database',
    API = 'api',
    DELEGATION = 'delegation',
    PIECE = 'piece',
    FLOW = 'flow',
    MCP = 'mcp',
}

const TOOL_CATEGORY_MAP: Record<string, ActivityCategory> = {
    // Browser tools
    browse_navigate: ActivityCategory.BROWSER,
    browse_click: ActivityCategory.BROWSER,
    browse_type: ActivityCategory.BROWSER,
    browse_screenshot: ActivityCategory.BROWSER,
    browse_extract_text: ActivityCategory.BROWSER,
    browse_scroll: ActivityCategory.BROWSER,
    // Terminal / workspace
    workspace_shell: ActivityCategory.TERMINAL,
    workspace_code_execute: ActivityCategory.CODE,
    workspace_write_file: ActivityCategory.DOCUMENT,
    workspace_read_file: ActivityCategory.DOCUMENT,
    workspace_list_credentials: ActivityCategory.TERMINAL,
    // Documents
    generate_document: ActivityCategory.DOCUMENT,
    doc_save: ActivityCategory.DOCUMENT,
    doc_list: ActivityCategory.DOCUMENT,
    doc_read: ActivityCategory.DOCUMENT,
    doc_delete: ActivityCategory.DOCUMENT,
    // Charts
    generate_chart: ActivityCategory.CHART,
    // Memory
    memory_remember: ActivityCategory.MEMORY,
    memory_recall: ActivityCategory.MEMORY,
    // Delegation
    delegate_task: ActivityCategory.DELEGATION,
    // Database
    db_query: ActivityCategory.DATABASE,
    db_list_connections: ActivityCategory.DATABASE,
    db_list_tables: ActivityCategory.DATABASE,
    db_describe_table: ActivityCategory.DATABASE,
    // API
    api_import: ActivityCategory.API,
    api_list_endpoints: ActivityCategory.API,
    api_call: ActivityCategory.API,
    // Web search
    web_search: ActivityCategory.BROWSER,
    scrape_url: ActivityCategory.BROWSER,
}

const PREFIX_CATEGORY_MAP: Array<{ prefix: string; category: ActivityCategory }> = [
    { prefix: 'browse_', category: ActivityCategory.BROWSER },
    { prefix: 'workspace_', category: ActivityCategory.TERMINAL },
    { prefix: 'email_', category: ActivityCategory.EMAIL },
    { prefix: 'calendar_', category: ActivityCategory.CALENDAR },
    { prefix: 'kb_', category: ActivityCategory.KNOWLEDGE },
    { prefix: 'db_', category: ActivityCategory.DATABASE },
    { prefix: 'api_', category: ActivityCategory.API },
    { prefix: 'doc_', category: ActivityCategory.DOCUMENT },
    { prefix: 'memory_', category: ActivityCategory.MEMORY },
    { prefix: 'flow_', category: ActivityCategory.FLOW },
    { prefix: 'web_search', category: ActivityCategory.BROWSER },
    { prefix: 'scrape_', category: ActivityCategory.BROWSER },
]

export function classifyToolCategory(toolName: string): ActivityCategory {
    // Exact match first
    const exact = TOOL_CATEGORY_MAP[toolName]
    if (exact) return exact

    // Prefix match
    for (const { prefix, category } of PREFIX_CATEGORY_MAP) {
        if (toolName.startsWith(prefix)) return category
    }

    return ActivityCategory.PIECE
}

/**
 * Extract safe preview arguments for display in the activity panel.
 * Only returns non-sensitive fields relevant to the tool type.
 */
export function extractActivityArgs(
    toolName: string,
    args: Record<string, unknown>,
): Record<string, unknown> {
    switch (toolName) {
        case 'browse_navigate':
            return { url: truncate(String(args['url'] ?? ''), 120) }
        case 'browse_click':
            return { selector: truncate(String(args['selector'] ?? ''), 80) }
        case 'browse_type':
            return { selector: truncate(String(args['selector'] ?? ''), 60), text: truncate(String(args['text'] ?? ''), 40) }
        case 'browse_extract_text':
            return { selector: truncate(String(args['selector'] ?? ''), 80) }
        case 'browse_scroll':
            return { direction: args['direction'] }
        case 'browse_screenshot':
            return {}
        case 'workspace_shell':
            return { command: truncate(String(args['command'] ?? ''), 120) }
        case 'workspace_code_execute':
            return { language: args['language'] }
        case 'workspace_write_file':
            return { path: truncate(String(args['path'] ?? ''), 100) }
        case 'workspace_read_file':
            return { path: truncate(String(args['path'] ?? ''), 100) }
        case 'generate_document':
            return { filename: args['filename'], format: args['format'] }
        case 'generate_chart':
            return { type: args['type'], title: truncate(String(args['title'] ?? ''), 60) }
        case 'db_query':
            return { query: truncate(String(args['query'] ?? ''), 100) }
        case 'db_list_tables':
            return { database: args['database'] }
        case 'db_describe_table':
            return { table: args['table'] }
        case 'api_call':
            return { method: args['method'], path: truncate(String(args['path'] ?? ''), 80) }
        case 'api_import':
            return { url: truncate(String(args['url'] ?? ''), 100) }
        case 'memory_remember':
            return { title: truncate(String(args['title'] ?? ''), 60) }
        case 'memory_recall':
            return { query: truncate(String(args['query'] ?? ''), 80) }
        case 'delegate_task':
            return { specialist: args['specialist'] }
        case 'web_search':
            return { query: truncate(String(args['query'] ?? ''), 120) }
        case 'scrape_url':
            return { url: truncate(String(args['url'] ?? ''), 120) }
        default:
            return {}
    }
}

function truncate(str: string, maxLen: number): string {
    if (str.length <= maxLen) return str
    return str.substring(0, maxLen) + '...'
}

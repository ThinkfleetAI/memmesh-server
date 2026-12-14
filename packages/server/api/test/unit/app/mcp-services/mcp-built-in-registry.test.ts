import { McpServiceCategory, McpBuiltInProviderId } from '@activepieces/shared'
import { mcpBuiltInRegistry } from '../../../../src/app/mcp-services/mcp-built-in-registry'

describe('McpBuiltInRegistry', () => {
    beforeAll(() => {
        mcpBuiltInRegistry.initialize()
    })

    it('initializes all 4 service categories', () => {
        const services = mcpBuiltInRegistry.getAllServices()
        expect(services.length).toBeGreaterThanOrEqual(4)

        expect(mcpBuiltInRegistry.getService(McpServiceCategory.EMAIL)).toBeDefined()
        expect(mcpBuiltInRegistry.getService(McpServiceCategory.WEB_SEARCH)).toBeDefined()
        expect(mcpBuiltInRegistry.getService(McpServiceCategory.CALENDAR)).toBeDefined()
        expect(mcpBuiltInRegistry.getService(McpServiceCategory.DRIVE)).toBeDefined()
    })

    it('is idempotent — calling initialize twice does not duplicate services', () => {
        const countBefore = mcpBuiltInRegistry.getAllServices().length
        mcpBuiltInRegistry.initialize()
        expect(mcpBuiltInRegistry.getAllServices().length).toBe(countBefore)
    })

    describe('Web Search service', () => {
        it('has DuckDuckGo connectionless provider', () => {
            const service = mcpBuiltInRegistry.getService(McpServiceCategory.WEB_SEARCH)!
            const ddg = service.getProvider(McpBuiltInProviderId.DUCKDUCKGO)
            expect(ddg).toBeDefined()
            expect(ddg!.requiresConnection).toBe(false)
            expect(ddg!.pieceName).toBeNull()
        })

        it('has Exa connection-based provider', () => {
            const service = mcpBuiltInRegistry.getService(McpServiceCategory.WEB_SEARCH)!
            const exa = service.getProvider(McpBuiltInProviderId.EXA)
            expect(exa).toBeDefined()
            expect(exa!.requiresConnection).toBe(true)
            expect(exa!.pieceName).toBe('@activepieces/piece-exa')
        })

        it('has web_search and web_get_page tools', () => {
            const service = mcpBuiltInRegistry.getService(McpServiceCategory.WEB_SEARCH)!
            const tools = service.getToolDefinitions()
            const toolNames = tools.map(t => t.name)
            expect(toolNames).toContain('web_search')
            expect(toolNames).toContain('web_get_page')
        })
    })

    describe('Calendar service', () => {
        it('has Google Calendar and Outlook Calendar providers', () => {
            const service = mcpBuiltInRegistry.getService(McpServiceCategory.CALENDAR)!
            expect(service.getProvider(McpBuiltInProviderId.GOOGLE_CALENDAR)).toBeDefined()
            expect(service.getProvider(McpBuiltInProviderId.OUTLOOK_CALENDAR)).toBeDefined()
        })

        it('has all 5 calendar tools', () => {
            const service = mcpBuiltInRegistry.getService(McpServiceCategory.CALENDAR)!
            const toolNames = service.getToolDefinitions().map(t => t.name)
            expect(toolNames).toContain('calendar_list_events')
            expect(toolNames).toContain('calendar_get_event')
            expect(toolNames).toContain('calendar_create_event')
            expect(toolNames).toContain('calendar_update_event')
            expect(toolNames).toContain('calendar_delete_event')
        })
    })

    describe('Drive service', () => {
        it('has Google Drive and OneDrive providers', () => {
            const service = mcpBuiltInRegistry.getService(McpServiceCategory.DRIVE)!
            expect(service.getProvider(McpBuiltInProviderId.GOOGLE_DRIVE)).toBeDefined()
            expect(service.getProvider(McpBuiltInProviderId.ONEDRIVE)).toBeDefined()
        })

        it('has all 4 drive tools', () => {
            const service = mcpBuiltInRegistry.getService(McpServiceCategory.DRIVE)!
            const toolNames = service.getToolDefinitions().map(t => t.name)
            expect(toolNames).toContain('drive_search')
            expect(toolNames).toContain('drive_list_files')
            expect(toolNames).toContain('drive_get_file')
            expect(toolNames).toContain('drive_upload_file')
        })
    })

    describe('connectionless services', () => {
        it('getConnectionlessServices returns Web Search', () => {
            const connectionless = mcpBuiltInRegistry.getConnectionlessServices()
            expect(connectionless.length).toBeGreaterThanOrEqual(1)
            const categories = connectionless.map(s => s.category)
            expect(categories).toContain(McpServiceCategory.WEB_SEARCH)
        })

        it('does not include Calendar or Drive in connectionless', () => {
            const connectionless = mcpBuiltInRegistry.getConnectionlessServices()
            const categories = connectionless.map(s => s.category)
            expect(categories).not.toContain(McpServiceCategory.CALENDAR)
            expect(categories).not.toContain(McpServiceCategory.DRIVE)
        })
    })

    describe('hasProvider / resolveProvider', () => {
        it('hasProvider returns true for registered pieces', () => {
            expect(mcpBuiltInRegistry.hasProvider('@activepieces/piece-gmail')).toBe(true)
            expect(mcpBuiltInRegistry.hasProvider('@activepieces/piece-exa')).toBe(true)
            expect(mcpBuiltInRegistry.hasProvider('@activepieces/piece-google-calendar')).toBe(true)
            expect(mcpBuiltInRegistry.hasProvider('@activepieces/piece-google-drive')).toBe(true)
            expect(mcpBuiltInRegistry.hasProvider('@activepieces/piece-microsoft-onedrive')).toBe(true)
        })

        it('hasProvider returns false for unknown pieces', () => {
            expect(mcpBuiltInRegistry.hasProvider('@activepieces/piece-slack')).toBe(false)
            expect(mcpBuiltInRegistry.hasProvider('nonexistent')).toBe(false)
        })

        it('resolveProvider returns service + providerId', () => {
            const resolved = mcpBuiltInRegistry.resolveProvider('@activepieces/piece-google-drive')
            expect(resolved).not.toBeNull()
            expect(resolved!.providerId).toBe(McpBuiltInProviderId.GOOGLE_DRIVE)
        })
    })

    describe('getAllToolDefinitions', () => {
        it('returns tools from all services', () => {
            const allTools = mcpBuiltInRegistry.getAllToolDefinitions()
            const toolNames = allTools.map(t => t.name)

            // Should include tools from all 4 services
            expect(toolNames).toContain('web_search')
            expect(toolNames).toContain('calendar_list_events')
            expect(toolNames).toContain('drive_search')
        })

        it('each tool has required fields', () => {
            const allTools = mcpBuiltInRegistry.getAllToolDefinitions()
            for (const tool of allTools) {
                expect(tool.name).toBeTruthy()
                expect(tool.displayName).toBeTruthy()
                expect(tool.description).toBeTruthy()
                expect(tool.category).toBeTruthy()
                expect(Array.isArray(tool.parameters)).toBe(true)
            }
        })
    })
})

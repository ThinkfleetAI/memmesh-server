import { McpBuiltInProviderId, McpBuiltInToolDefinition, McpBuiltInToolResult, McpServiceCategory } from '@activepieces/shared'
import { BuiltInMcpService } from '../../../../src/app/mcp-services/core/base-mcp-service'
import { BuiltInMcpProvider } from '../../../../src/app/mcp-services/core/base-mcp-provider'
import { FastifyBaseLogger } from 'fastify'

// Concrete test implementations
class TestConnectionlessProvider extends BuiltInMcpProvider {
    readonly providerId = 'test-free' as McpBuiltInProviderId
    readonly displayName = 'Test Free'
    readonly pieceName = null
    readonly requiresConnection = false

    async executeTool(toolName: string, args: Record<string, unknown>): Promise<McpBuiltInToolResult> {
        return { success: true, output: `Free: ${toolName}` }
    }
}

class TestConnectedProvider extends BuiltInMcpProvider {
    readonly providerId = 'test-paid' as McpBuiltInProviderId
    readonly displayName = 'Test Paid'
    readonly pieceName = '@test/piece'
    readonly requiresConnection = true

    async executeTool(toolName: string, args: Record<string, unknown>): Promise<McpBuiltInToolResult> {
        return { success: true, output: `Paid: ${toolName}` }
    }
}

class TestService extends BuiltInMcpService {
    readonly category = McpServiceCategory.WEB_SEARCH
    readonly displayName = 'Test Service'
    readonly description = 'Service for testing'

    getToolDefinitions(): McpBuiltInToolDefinition[] {
        return [
            {
                name: 'test_tool',
                displayName: 'Test Tool',
                description: 'A test tool',
                category: McpServiceCategory.WEB_SEARCH,
                parameters: [],
            },
        ]
    }
}

const mockLog = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
    trace: vi.fn(),
    child: vi.fn().mockReturnThis(),
} as unknown as FastifyBaseLogger

describe('BuiltInMcpService', () => {
    let service: TestService

    beforeEach(() => {
        service = new TestService()
    })

    describe('registerProvider / getProvider', () => {
        it('registers and retrieves a provider', () => {
            const provider = new TestConnectedProvider()
            service.registerProvider(provider)
            expect(service.getProvider('test-paid' as McpBuiltInProviderId)).toBe(provider)
        })

        it('returns undefined for unregistered provider', () => {
            expect(service.getProvider('nonexistent' as McpBuiltInProviderId)).toBeUndefined()
        })
    })

    describe('connectionless provider helpers', () => {
        it('getConnectionlessProviders returns only connectionless providers', () => {
            service.registerProvider(new TestConnectionlessProvider())
            service.registerProvider(new TestConnectedProvider())

            const connectionless = service.getConnectionlessProviders()
            expect(connectionless).toHaveLength(1)
            expect(connectionless[0].requiresConnection).toBe(false)
        })

        it('hasConnectionlessProvider returns true when one exists', () => {
            service.registerProvider(new TestConnectionlessProvider())
            expect(service.hasConnectionlessProvider()).toBe(true)
        })

        it('hasConnectionlessProvider returns false when none exist', () => {
            service.registerProvider(new TestConnectedProvider())
            expect(service.hasConnectionlessProvider()).toBe(false)
        })

        it('getDefaultConnectionlessProvider returns the first connectionless provider', () => {
            service.registerProvider(new TestConnectionlessProvider())
            service.registerProvider(new TestConnectedProvider())

            const provider = service.getDefaultConnectionlessProvider()
            expect(provider).toBeDefined()
            expect(provider!.requiresConnection).toBe(false)
        })

        it('getDefaultConnectionlessProvider returns undefined when none exist', () => {
            service.registerProvider(new TestConnectedProvider())
            expect(service.getDefaultConnectionlessProvider()).toBeUndefined()
        })
    })

    describe('executeTool', () => {
        it('routes to the correct provider', async () => {
            service.registerProvider(new TestConnectionlessProvider())
            service.registerProvider(new TestConnectedProvider())

            const result = await service.executeTool({
                toolName: 'test_tool',
                args: {},
                providerId: 'test-free' as McpBuiltInProviderId,
                accessToken: '',
                log: mockLog,
            })
            expect(result.success).toBe(true)
            expect(result.output).toBe('Free: test_tool')
        })

        it('returns error for unregistered provider', async () => {
            const result = await service.executeTool({
                toolName: 'test_tool',
                args: {},
                providerId: 'nonexistent' as McpBuiltInProviderId,
                accessToken: '',
                log: mockLog,
            })
            expect(result.success).toBe(false)
            expect(result.output).toContain('No provider registered')
        })
    })
})

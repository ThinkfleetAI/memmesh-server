import { McpBuiltInProviderId } from '@activepieces/shared'
import { GoogleDriveProvider } from '../../../../src/app/mcp-services/services/drive/providers/google-drive-provider'
import { OneDriveProvider } from '../../../../src/app/mcp-services/services/drive/providers/onedrive-provider'
import { ExaProvider } from '../../../../src/app/mcp-services/services/web-search/providers/exa-provider'
import { GoogleCalendarProvider } from '../../../../src/app/mcp-services/services/calendar/providers/google-calendar-provider'
import { OutlookCalendarProvider } from '../../../../src/app/mcp-services/services/calendar/providers/outlook-calendar-provider'

const mockLog = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
    trace: vi.fn(),
    child: vi.fn().mockReturnThis(),
} as any

beforeEach(() => {
    vi.clearAllMocks()
})

afterEach(() => {
    vi.unstubAllGlobals()
})

describe('GoogleDriveProvider', () => {
    let provider: GoogleDriveProvider

    beforeEach(() => {
        provider = new GoogleDriveProvider()
    })

    it('has correct metadata', () => {
        expect(provider.providerId).toBe(McpBuiltInProviderId.GOOGLE_DRIVE)
        expect(provider.pieceName).toBe('@activepieces/piece-google-drive')
        expect(provider.requiresConnection).toBe(true)
    })

    it('returns error for unknown tool', async () => {
        const result = await provider.executeTool('unknown', {}, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Unknown tool')
    })

    it('returns error for missing file_id in drive_get_file', async () => {
        const result = await provider.executeTool('drive_get_file', {}, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameter: file_id')
    })

    it('returns error for missing params in drive_upload_file', async () => {
        const result = await provider.executeTool('drive_upload_file', { name: 'test.txt' }, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameters: name, content')
    })

    it('returns error for missing query in drive_search', async () => {
        const result = await provider.executeTool('drive_search', {}, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameter: query')
    })

    describe('upload multipart boundary', () => {
        it('uses random boundary for each upload', async () => {
            const fetchCalls: string[] = []
            vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init: RequestInit) => {
                // Capture the body to inspect the boundary
                if (init?.body) {
                    fetchCalls.push(String(init.body).substring(0, 100))
                }
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    json: () => Promise.resolve({ id: 'file1', webViewLink: 'https://drive.google.com/file1' }),
                    text: () => Promise.resolve('{}'),
                    headers: new Headers(),
                })
            }))

            await provider.executeTool('drive_upload_file', {
                name: 'test1.txt',
                content: 'Hello World 1',
            }, 'token', mockLog)

            await provider.executeTool('drive_upload_file', {
                name: 'test2.txt',
                content: 'Hello World 2',
            }, 'token', mockLog)

            // Both calls should have different boundaries
            expect(fetchCalls.length).toBe(2)
            // Extract boundary from the bodies (they start with --<boundary>)
            const boundary1 = fetchCalls[0].match(/^--(-+AP\w+)/)?.[1]
            const boundary2 = fetchCalls[1].match(/^--(-+AP\w+)/)?.[1]
            expect(boundary1).toBeTruthy()
            expect(boundary2).toBeTruthy()
            expect(boundary1).not.toBe(boundary2)
        })

        it('includes metadata and content in multipart body', async () => {
            let capturedBody = ''
            let capturedContentType = ''
            vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init: RequestInit) => {
                capturedBody = String(init?.body ?? '')
                capturedContentType = (init?.headers as Record<string, string>)?.['Content-Type'] ?? ''
                return Promise.resolve({
                    ok: true,
                    status: 200,
                    json: () => Promise.resolve({ id: 'file1' }),
                    text: () => Promise.resolve('{}'),
                    headers: new Headers(),
                })
            }))

            const result = await provider.executeTool('drive_upload_file', {
                name: 'report.md',
                content: '# My Report\n\nHello World',
                mime_type: 'text/markdown',
                folder_id: 'folder123',
            }, 'token', mockLog)

            expect(result.success).toBe(true)
            // Body should contain JSON metadata and the file content
            expect(capturedBody).toContain('"name":"report.md"')
            expect(capturedBody).toContain('"mimeType":"text/markdown"')
            expect(capturedBody).toContain('"parents":["folder123"]')
            expect(capturedBody).toContain('# My Report')
            expect(capturedBody).toContain('Hello World')
            // Content-Type should be multipart/related with boundary
            expect(capturedContentType).toMatch(/multipart\/related; boundary=/)
        })
    })

    describe('search files', () => {
        it('formats search results correctly', async () => {
            vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
                ok: true,
                status: 200,
                json: () => Promise.resolve({
                    files: [
                        { id: 'f1', name: 'Report.pdf', mimeType: 'application/pdf', size: '1048576', modifiedTime: '2024-01-01T00:00:00Z' },
                        { id: 'f2', name: 'Docs', mimeType: 'application/vnd.google-apps.folder' },
                    ],
                }),
                text: () => Promise.resolve(''),
                headers: new Headers(),
            }))

            const result = await provider.executeTool('drive_search', { query: 'report' }, 'token', mockLog)
            expect(result.success).toBe(true)
            expect(result.output).toContain('Report.pdf')
            expect(result.output).toContain('PDF')
            expect(result.output).toContain('1.0 MB')
            expect(result.output).toContain('Docs')
            expect(result.output).toContain('Folder')
        })
    })
})

describe('OneDriveProvider', () => {
    let provider: OneDriveProvider

    beforeEach(() => {
        provider = new OneDriveProvider()
    })

    it('has correct metadata', () => {
        expect(provider.providerId).toBe(McpBuiltInProviderId.ONEDRIVE)
        expect(provider.pieceName).toBe('@activepieces/piece-microsoft-onedrive')
        expect(provider.requiresConnection).toBe(true)
    })

    it('returns error for unknown tool', async () => {
        const result = await provider.executeTool('unknown', {}, 'token', mockLog)
        expect(result.success).toBe(false)
    })

    it('returns error for missing file_id', async () => {
        const result = await provider.executeTool('drive_get_file', {}, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameter: file_id')
    })

    it('returns error for missing upload params', async () => {
        const result = await provider.executeTool('drive_upload_file', {}, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameters')
    })
})

describe('ExaProvider', () => {
    let provider: ExaProvider

    beforeEach(() => {
        provider = new ExaProvider()
    })

    it('has correct metadata', () => {
        expect(provider.providerId).toBe(McpBuiltInProviderId.EXA)
        expect(provider.pieceName).toBe('@activepieces/piece-exa')
        expect(provider.requiresConnection).toBe(true)
    })

    it('returns error for missing query', async () => {
        const result = await provider.executeTool('web_search', {}, 'api-key', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameter: query')
    })

    it('returns error for missing url in web_get_page', async () => {
        const result = await provider.executeTool('web_get_page', {}, 'api-key', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameter: url')
    })

    it('uses x-api-key header (not Bearer token)', async () => {
        let capturedHeaders: Record<string, string> = {}
        vi.stubGlobal('fetch', vi.fn().mockImplementation((_url: string, init: RequestInit) => {
            capturedHeaders = Object.fromEntries(
                Object.entries(init?.headers as Record<string, string>),
            )
            return Promise.resolve({
                ok: true,
                status: 200,
                json: () => Promise.resolve({ results: [{ title: 'Test', url: 'https://test.com', text: 'snippet' }] }),
                text: () => Promise.resolve(''),
                headers: new Headers(),
            })
        }))

        await provider.executeTool('web_search', { query: 'test' }, 'sk-my-exa-key', mockLog)

        // Should use x-api-key header, NOT Authorization: Bearer
        expect(capturedHeaders['x-api-key']).toBe('sk-my-exa-key')
        // Authorization should be empty or not present (since accessToken is '' in apiRequest call)
        expect(capturedHeaders['Authorization']).toBeUndefined()
    })

    it('formats search results correctly', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            status: 200,
            json: () => Promise.resolve({
                results: [
                    { title: 'First Result', url: 'https://first.com', text: 'This is the first result', publishedDate: '2024-06-01' },
                    { title: 'Second Result', url: 'https://second.com', text: 'This is the second result' },
                ],
            }),
            text: () => Promise.resolve(''),
            headers: new Headers(),
        }))

        const result = await provider.executeTool('web_search', { query: 'test', max_results: 5 }, 'key', mockLog)
        expect(result.success).toBe(true)
        expect(result.output).toContain('Found 2 results')
        expect(result.output).toContain('First Result')
        expect(result.output).toContain('https://first.com')
        expect(result.output).toContain('2024-06-01')
        expect(result.output).toContain('Second Result')
    })

    it('returns error for unknown tool', async () => {
        const result = await provider.executeTool('unknown', {}, 'key', mockLog)
        expect(result.success).toBe(false)
    })
})

describe('GoogleCalendarProvider', () => {
    let provider: GoogleCalendarProvider

    beforeEach(() => {
        provider = new GoogleCalendarProvider()
    })

    it('has correct metadata', () => {
        expect(provider.providerId).toBe(McpBuiltInProviderId.GOOGLE_CALENDAR)
        expect(provider.pieceName).toBe('@activepieces/piece-google-calendar')
        expect(provider.requiresConnection).toBe(true)
    })

    it('returns error for missing required params in create_event', async () => {
        const result = await provider.executeTool('calendar_create_event', {
            title: 'Meeting',
            // Missing start_time and end_time
        }, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameters')
    })

    it('returns error for missing event_id in get_event', async () => {
        const result = await provider.executeTool('calendar_get_event', {}, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameter: event_id')
    })

    it('returns error for missing event_id in delete_event', async () => {
        const result = await provider.executeTool('calendar_delete_event', {}, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameter: event_id')
    })

    it('returns error for unknown tool', async () => {
        const result = await provider.executeTool('unknown', {}, 'token', mockLog)
        expect(result.success).toBe(false)
    })
})

describe('OutlookCalendarProvider', () => {
    let provider: OutlookCalendarProvider

    beforeEach(() => {
        provider = new OutlookCalendarProvider()
    })

    it('has correct metadata', () => {
        expect(provider.providerId).toBe(McpBuiltInProviderId.OUTLOOK_CALENDAR)
        expect(provider.pieceName).toBe('@activepieces/piece-microsoft-outlook-calendar')
        expect(provider.requiresConnection).toBe(true)
    })

    it('returns error for missing required params in create_event', async () => {
        const result = await provider.executeTool('calendar_create_event', {
            title: 'Meeting',
        }, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameters')
    })

    it('returns error for missing event_id in delete_event', async () => {
        const result = await provider.executeTool('calendar_delete_event', {}, 'token', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameter: event_id')
    })
})

import {
    parseDuckDuckGoResults,
    extractRealUrl,
    stripHtmlTags,
    stripHtmlToText,
    _resetRateLimiterForTesting,
    DuckDuckGoProvider,
} from '../../../../src/app/mcp-services/services/web-search/providers/duckduckgo-provider'

// Mock logger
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
    _resetRateLimiterForTesting()
})

describe('extractRealUrl', () => {
    it('extracts URL from DuckDuckGo uddg redirect', () => {
        const raw = '//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fpage&rut=abc123'
        expect(extractRealUrl(raw)).toBe('https://example.com/page')
    })

    it('returns original URL when no uddg param', () => {
        expect(extractRealUrl('https://example.com')).toBe('https://example.com')
    })

    it('handles malformed uddg gracefully', () => {
        const raw = '//duckduckgo.com/l/?uddg=%ZZ%invalid'
        // decodeURIComponent will throw, should fall back to rawUrl
        expect(extractRealUrl(raw)).toBe(raw)
    })

    it('handles uddg with complex encoded URL', () => {
        const encodedUrl = encodeURIComponent('https://docs.example.com/api?q=hello&lang=en')
        const raw = `//duckduckgo.com/l/?uddg=${encodedUrl}&rut=xyz`
        expect(extractRealUrl(raw)).toBe('https://docs.example.com/api?q=hello&lang=en')
    })
})

describe('stripHtmlTags', () => {
    it('strips simple HTML tags', () => {
        expect(stripHtmlTags('<b>bold</b> text')).toBe('bold text')
    })

    it('decodes HTML entities', () => {
        expect(stripHtmlTags('&amp; &lt; &gt; &quot; &#39;')).toBe('& < > " \'')
    })

    it('handles &#x27; entity', () => {
        expect(stripHtmlTags('don&#x27;t')).toBe("don't")
    })

    it('handles &nbsp; entity', () => {
        expect(stripHtmlTags('hello&nbsp;world')).toBe('hello world')
    })

    it('handles numeric entities', () => {
        expect(stripHtmlTags('&#169; &#174;')).toBe('© ®')
    })

    it('handles nested tags', () => {
        expect(stripHtmlTags('<div><span>nested</span></div>')).toBe('nested')
    })

    it('returns empty string for empty input', () => {
        expect(stripHtmlTags('')).toBe('')
    })
})

describe('stripHtmlToText', () => {
    it('removes script blocks', () => {
        const html = '<p>Hello</p><script>alert("xss")</script><p>World</p>'
        const text = stripHtmlToText(html)
        expect(text).toContain('Hello')
        expect(text).toContain('World')
        expect(text).not.toContain('alert')
        expect(text).not.toContain('script')
    })

    it('removes style blocks', () => {
        const html = '<style>.x{color:red}</style><p>Content</p>'
        expect(stripHtmlToText(html)).toBe('Content')
    })

    it('removes nav, header, footer, aside blocks', () => {
        const html = '<nav>Menu</nav><header>Head</header><main>Content</main><footer>Foot</footer><aside>Side</aside>'
        const text = stripHtmlToText(html)
        expect(text).not.toContain('Menu')
        expect(text).not.toContain('Head')
        expect(text).toContain('Content')
        expect(text).not.toContain('Foot')
        expect(text).not.toContain('Side')
    })

    it('removes HTML comments', () => {
        const html = '<!-- This is a comment --><p>Visible</p>'
        const text = stripHtmlToText(html)
        expect(text).toContain('Visible')
        expect(text).not.toContain('comment')
    })

    it('converts block elements to newlines', () => {
        const html = '<p>Para 1</p><p>Para 2</p>'
        const text = stripHtmlToText(html)
        expect(text).toContain('Para 1')
        expect(text).toContain('Para 2')
        // Should have newline separation
        expect(text).toMatch(/Para 1\n+\s*Para 2/)
    })

    it('normalizes excessive whitespace', () => {
        const html = '<p>  Hello    World  </p>'
        const text = stripHtmlToText(html)
        expect(text).toBe('Hello World')
    })
})

describe('parseDuckDuckGoResults', () => {
    it('parses Pattern 1: result__a + result__snippet', () => {
        const html = `
            <div class="result">
                <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com">Example Site</a>
                <a class="result__snippet">This is a snippet about example.</a>
            </div>
            <div class="result">
                <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Ftest.org">Test Org</a>
                <a class="result__snippet">Test description here.</a>
            </div>
        `
        const results = parseDuckDuckGoResults(html, 5, mockLog)
        expect(results).toHaveLength(2)
        expect(results[0]).toEqual({
            title: 'Example Site',
            url: 'https://example.com',
            snippet: 'This is a snippet about example.',
        })
        expect(results[1]).toEqual({
            title: 'Test Org',
            url: 'https://test.org',
            snippet: 'Test description here.',
        })
    })

    it('respects maxResults limit', () => {
        const html = `
            <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fa.com">A</a>
            <a class="result__snippet">Snippet A</a>
            <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fb.com">B</a>
            <a class="result__snippet">Snippet B</a>
            <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fc.com">C</a>
            <a class="result__snippet">Snippet C</a>
        `
        const results = parseDuckDuckGoResults(html, 2, mockLog)
        expect(results).toHaveLength(2)
        expect(results[0].title).toBe('A')
        expect(results[1].title).toBe('B')
    })

    it('parses Pattern 2: result results_links blocks', () => {
        const html = `
            <div class="result results_links results_links_deep">
                <a href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fsite1.com">Site One</a>
                <span class="result__snippet">Snippet for site one</span>
            </div>
            <div class="result results_links">
                <a href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fsite2.com">Site Two</a>
                <span class="result__snippet">Snippet for site two</span>
            </div>
        `
        // Pattern 1 won't match (no result__a class), so Pattern 2 should be tried
        const results = parseDuckDuckGoResults(html, 5, mockLog)
        expect(results.length).toBeGreaterThanOrEqual(1)
        expect(results[0].title).toBe('Site One')
        expect(results[0].url).toBe('https://site1.com')
    })

    it('falls back to Pattern 3: generic link extraction', () => {
        // HTML with no result__a or result results_links patterns
        const html = `
            <html><body>
                <a href="https://real-result.com/article">Interesting Article About AI</a>
                <a href="https://another-result.com/page">Another Page Title</a>
                <a href="https://duckduckgo.com/internal">Skip Me</a>
                <a href="https://duck.co/something">Skip Me Too</a>
            </body></html>
        `
        const results = parseDuckDuckGoResults(html, 5, mockLog)
        expect(results.length).toBe(2)
        expect(results[0].url).toBe('https://real-result.com/article')
        expect(results[1].url).toBe('https://another-result.com/page')
        // Pattern 3 logs a warning
        expect(mockLog.warn).toHaveBeenCalledWith(
            expect.stringContaining('generic fallback'),
        )
    })

    it('returns empty array when all patterns fail', () => {
        const html = '<html><body>No links here at all</body></html>'
        const results = parseDuckDuckGoResults(html, 5, mockLog)
        expect(results).toHaveLength(0)
        expect(mockLog.warn).toHaveBeenCalledWith(
            expect.objectContaining({ htmlSnippet: expect.any(String) }),
            expect.stringContaining('all patterns failed'),
        )
    })

    it('skips DuckDuckGo internal links in Pattern 3', () => {
        const html = `
            <a href="https://duckduckgo.com/privacy">Privacy</a>
            <a href="https://duck.co/help">Help</a>
            <a href="https://real-site.com">Real Site</a>
        `
        const results = parseDuckDuckGoResults(html, 10, mockLog)
        expect(results).toHaveLength(1)
        expect(results[0].url).toBe('https://real-site.com')
    })

    it('deduplicates URLs in Pattern 3', () => {
        const html = `
            <a href="https://example.com">First Link</a>
            <a href="https://example.com">Duplicate Link</a>
            <a href="https://other.com">Other Link</a>
        `
        const results = parseDuckDuckGoResults(html, 10, mockLog)
        const urls = results.map(r => r.url)
        expect(new Set(urls).size).toBe(urls.length) // no duplicates
    })

    it('handles HTML entities in titles and snippets', () => {
        const html = `
            <a class="result__a" href="https://example.com">Tom &amp; Jerry&#39;s Guide</a>
            <a class="result__snippet">A &quot;great&quot; resource for &lt;developers&gt;</a>
        `
        const results = parseDuckDuckGoResults(html, 5, mockLog)
        expect(results[0].title).toBe("Tom & Jerry's Guide")
        expect(results[0].snippet).toBe('A "great" resource for <developers>')
    })
})

describe('DuckDuckGoProvider rate limiter', () => {
    let provider: DuckDuckGoProvider

    beforeEach(() => {
        provider = new DuckDuckGoProvider()
        _resetRateLimiterForTesting()
        // Mock fetch globally to avoid real HTTP calls
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            status: 200,
            text: () => Promise.resolve('<html><body><a class="result__a" href="https://example.com">Result</a><a class="result__snippet">Snippet</a></body></html>'),
            headers: new Headers({ 'content-type': 'text/html' }),
        }))
    })

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('allows requests within rate limit', async () => {
        const result = await provider.executeTool('web_search', { query: 'test' }, '', mockLog)
        expect(result.success).toBe(true)
    })

    it('blocks requests when rate limit exceeded', async () => {
        // Exhaust the rate limit (10 requests)
        for (let i = 0; i < 10; i++) {
            await provider.executeTool('web_search', { query: `test ${i}` }, '', mockLog)
        }

        // 11th request should be rate limited
        const result = await provider.executeTool('web_search', { query: 'blocked' }, '', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('rate limited')
    })

    it('rate limits getPage too', async () => {
        // Exhaust the rate limit
        for (let i = 0; i < 10; i++) {
            await provider.executeTool('web_search', { query: `test ${i}` }, '', mockLog)
        }

        const result = await provider.executeTool('web_get_page', { url: 'https://example.com' }, '', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('rate limited')
    })
})

describe('DuckDuckGoProvider executeTool', () => {
    let provider: DuckDuckGoProvider

    beforeEach(() => {
        provider = new DuckDuckGoProvider()
        _resetRateLimiterForTesting()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('returns error for unknown tool', async () => {
        const result = await provider.executeTool('unknown_tool', {}, '', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Unknown tool')
    })

    it('returns error for missing query', async () => {
        const result = await provider.executeTool('web_search', {}, '', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameter: query')
    })

    it('returns error for missing url in getPage', async () => {
        const result = await provider.executeTool('web_get_page', {}, '', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Missing required parameter: url')
    })

    it('rejects non-HTTP URLs', async () => {
        const result = await provider.executeTool('web_get_page', { url: 'ftp://example.com' }, '', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Only HTTP and HTTPS')
    })

    it('rejects invalid URLs', async () => {
        const result = await provider.executeTool('web_get_page', { url: 'not-a-url' }, '', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Invalid URL')
    })

    it('rejects unsupported content types in getPage', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            status: 200,
            text: () => Promise.resolve('binary data'),
            headers: new Headers({ 'content-type': 'application/octet-stream' }),
        }))

        const result = await provider.executeTool('web_get_page', { url: 'https://example.com/file.bin' }, '', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Unsupported content type')
    })

    it('fetches and strips HTML for getPage', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            status: 200,
            text: () => Promise.resolve('<html><head><style>.x{}</style></head><body><p>Hello World</p><script>bad()</script></body></html>'),
            headers: new Headers({ 'content-type': 'text/html' }),
        }))

        const result = await provider.executeTool('web_get_page', { url: 'https://example.com' }, '', mockLog)
        expect(result.success).toBe(true)
        expect(result.output).toContain('Hello World')
        expect(result.output).not.toContain('bad()')
        expect(result.output).not.toContain('.x{}')
    })

    it('truncates page content at 6000 chars', async () => {
        const longContent = 'A'.repeat(7000)
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            status: 200,
            text: () => Promise.resolve(longContent),
            headers: new Headers({ 'content-type': 'text/plain' }),
        }))

        const result = await provider.executeTool('web_get_page', { url: 'https://example.com' }, '', mockLog)
        expect(result.success).toBe(true)
        expect(result.output).toContain('[Content truncated')
        expect(result.output.length).toBeLessThan(7000)
    })

    it('handles fetch errors gracefully', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network error')))

        const result = await provider.executeTool('web_search', { query: 'test' }, '', mockLog)
        expect(result.success).toBe(false)
        expect(result.output).toContain('Web search failed')
    })

    it('provider has correct metadata', () => {
        expect(provider.providerId).toBe('duckduckgo')
        expect(provider.pieceName).toBeNull()
        expect(provider.requiresConnection).toBe(false)
    })
})

import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { PDFDocument } from 'pdf-lib'
import {
    generateDocumentBuffer,
    resolveFormat,
    FORMAT_MIME,
    EXT_MIME,
} from '../../../../src/app/chatbot/agent-document-generator'

// ---------------------------------------------------------------------------
// resolveFormat
// ---------------------------------------------------------------------------

describe('resolveFormat', () => {
    it('resolves xlsx extension', () => {
        const result = resolveFormat('xlsx')
        expect(result.mimeType).toBe(FORMAT_MIME.xlsx)
        expect(result.isBinary).toBe(true)
    })

    it('resolves docx extension', () => {
        const result = resolveFormat('docx')
        expect(result.mimeType).toBe(FORMAT_MIME.docx)
        expect(result.isBinary).toBe(true)
    })

    it('resolves pptx extension', () => {
        const result = resolveFormat('pptx')
        expect(result.isBinary).toBe(true)
    })

    it('resolves pdf extension', () => {
        const result = resolveFormat('pdf')
        expect(result.mimeType).toBe('application/pdf')
        expect(result.isBinary).toBe(true)
    })

    it('resolves text extension as non-binary', () => {
        const result = resolveFormat('txt')
        expect(result.mimeType).toBe('text/plain')
        expect(result.isBinary).toBe(false)
    })

    it('explicit format overrides extension', () => {
        const result = resolveFormat('txt', 'xlsx')
        expect(result.mimeType).toBe(FORMAT_MIME.xlsx)
        expect(result.isBinary).toBe(true)
    })

    it('unknown extension falls back to text/plain', () => {
        const result = resolveFormat('xyz')
        expect(result.mimeType).toBe('text/plain')
        expect(result.isBinary).toBe(false)
    })
})

// ---------------------------------------------------------------------------
// XLSX generation
// ---------------------------------------------------------------------------

describe('generateDocumentBuffer - xlsx', () => {
    it('generates a valid xlsx from CSV content', async () => {
        const csv = 'Name,Age,City\nAlice,30,NYC\nBob,25,LA'
        const buffer = await generateDocumentBuffer(csv, 'test.xlsx', 'xlsx')

        expect(buffer).toBeInstanceOf(Buffer)
        expect(buffer.length).toBeGreaterThan(0)

        // Parse and verify content
        const wb = XLSX.read(buffer)
        const ws = wb.Sheets[wb.SheetNames[0]]
        const data = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1 })
        expect(data[0]).toEqual(['Name', 'Age', 'City'])
        expect(data[1]).toEqual(['Alice', '30', 'NYC'])
        expect(data[2]).toEqual(['Bob', '25', 'LA'])
    })

    it('handles quoted CSV fields with commas', async () => {
        const csv = 'Name,Description\n"Smith, John","A ""great"" person"\nJane,Simple'
        const buffer = await generateDocumentBuffer(csv, 'test.xlsx', 'xlsx')

        const wb = XLSX.read(buffer)
        const ws = wb.Sheets[wb.SheetNames[0]]
        const data = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1 })
        expect(data[1][0]).toBe('Smith, John')
        expect(data[1][1]).toBe('A "great" person')
    })

    it('handles empty content gracefully', async () => {
        const buffer = await generateDocumentBuffer('', 'test.xlsx', 'xlsx')
        expect(buffer).toBeInstanceOf(Buffer)
        expect(buffer.length).toBeGreaterThan(0)
    })

    it('handles single-column CSV', async () => {
        const csv = 'ID\n1\n2\n3'
        const buffer = await generateDocumentBuffer(csv, 'test.xlsx', 'xlsx')

        const wb = XLSX.read(buffer)
        const ws = wb.Sheets[wb.SheetNames[0]]
        const data = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1 })
        expect(data).toHaveLength(4)
        expect(data[0]).toEqual(['ID'])
    })

    it('rejects content exceeding size limit', async () => {
        const hugeContent = 'a'.repeat(6 * 1024 * 1024) // 6 MB
        await expect(generateDocumentBuffer(hugeContent, 'huge.xlsx', 'xlsx'))
            .rejects.toThrow(/Content too large/)
    })
})

// ---------------------------------------------------------------------------
// DOCX generation
// ---------------------------------------------------------------------------

describe('generateDocumentBuffer - docx', () => {
    it('generates a valid docx buffer', async () => {
        const md = '# Title\n\nSome paragraph text.\n\n- Bullet one\n- Bullet two\n\n1. First\n2. Second'
        const buffer = await generateDocumentBuffer(md, 'test.docx', 'docx')

        expect(buffer).toBeInstanceOf(Buffer)
        expect(buffer.length).toBeGreaterThan(0)

        // DOCX is a ZIP file — check magic bytes PK
        expect(buffer[0]).toBe(0x50) // P
        expect(buffer[1]).toBe(0x4B) // K
    })

    it('handles markdown with bold and italic', async () => {
        const md = 'This is **bold** and *italic* and ***both***.'
        const buffer = await generateDocumentBuffer(md, 'test.docx', 'docx')
        expect(buffer).toBeInstanceOf(Buffer)
        expect(buffer.length).toBeGreaterThan(0)
    })

    it('handles code blocks', async () => {
        const md = '```javascript\nconst x = 1;\nconsole.log(x);\n```'
        const buffer = await generateDocumentBuffer(md, 'test.docx', 'docx')
        expect(buffer).toBeInstanceOf(Buffer)
        expect(buffer.length).toBeGreaterThan(0)
    })

    it('handles blockquotes', async () => {
        const md = '> This is a blockquote\n> Second line'
        const buffer = await generateDocumentBuffer(md, 'test.docx', 'docx')
        expect(buffer).toBeInstanceOf(Buffer)
    })

    it('handles markdown tables', async () => {
        const md = '| Name | Age |\n|------|-----|\n| Alice | 30 |\n| Bob | 25 |'
        const buffer = await generateDocumentBuffer(md, 'test.docx', 'docx')
        expect(buffer).toBeInstanceOf(Buffer)
        expect(buffer.length).toBeGreaterThan(100)
    })

    it('handles empty content', async () => {
        const buffer = await generateDocumentBuffer('', 'test.docx', 'docx')
        expect(buffer).toBeInstanceOf(Buffer)
    })

    it('handles nested bullets', async () => {
        const md = '- Top level\n  - Nested item\n- Another top'
        const buffer = await generateDocumentBuffer(md, 'test.docx', 'docx')
        expect(buffer).toBeInstanceOf(Buffer)
    })
})

// ---------------------------------------------------------------------------
// PPTX generation
// ---------------------------------------------------------------------------

describe('generateDocumentBuffer - pptx', () => {
    it('generates a valid pptx buffer', async () => {
        const md = '## Slide 1\n\nBullet point one\n\n---\n\n## Slide 2\n\n- Item A\n- Item B'
        const buffer = await generateDocumentBuffer(md, 'test.pptx', 'pptx')

        expect(buffer).toBeInstanceOf(Buffer)
        expect(buffer.length).toBeGreaterThan(0)
        // PPTX is also a ZIP
        expect(buffer[0]).toBe(0x50)
        expect(buffer[1]).toBe(0x4B)
    })

    it('creates single slide for short content', async () => {
        const buffer = await generateDocumentBuffer('Hello world', 'test.pptx', 'pptx')
        expect(buffer).toBeInstanceOf(Buffer)
        expect(buffer.length).toBeGreaterThan(0)
    })

    it('handles empty content', async () => {
        const buffer = await generateDocumentBuffer('', 'test.pptx', 'pptx')
        expect(buffer).toBeInstanceOf(Buffer)
    })

    it('handles tables in slides', async () => {
        const md = '## Data Table\n\n| Col1 | Col2 |\n|------|------|\n| A | B |\n| C | D |'
        const buffer = await generateDocumentBuffer(md, 'test.pptx', 'pptx')
        expect(buffer).toBeInstanceOf(Buffer)
        expect(buffer.length).toBeGreaterThan(0)
    })
})

// ---------------------------------------------------------------------------
// PDF generation
// ---------------------------------------------------------------------------

describe('generateDocumentBuffer - pdf', () => {
    it('generates a valid pdf buffer', async () => {
        const md = '# Report\n\n## Section 1\n\nSome text here.\n\n- Bullet\n- Another bullet'
        const buffer = await generateDocumentBuffer(md, 'test.pdf', 'pdf')

        expect(buffer).toBeInstanceOf(Buffer)
        expect(buffer.length).toBeGreaterThan(0)

        // Verify it's a valid PDF by loading it
        const pdfDoc = await PDFDocument.load(buffer)
        expect(pdfDoc.getPageCount()).toBeGreaterThanOrEqual(1)
    })

    it('handles long content with page breaks', async () => {
        const lines = Array.from({ length: 200 }, (_, i) => `Line ${i + 1}: This is a line of text that should wrap.`)
        const buffer = await generateDocumentBuffer(lines.join('\n'), 'test.pdf', 'pdf')

        const pdfDoc = await PDFDocument.load(buffer)
        expect(pdfDoc.getPageCount()).toBeGreaterThan(1)
    })

    it('sanitizes non-Latin characters', async () => {
        const content = 'Hello \u4e16\u754c (world in Chinese) and \u041f\u0440\u0438\u0432\u0435\u0442 (Russian)'
        // Should not throw — non-Latin chars get replaced with ?
        const buffer = await generateDocumentBuffer(content, 'test.pdf', 'pdf')
        expect(buffer).toBeInstanceOf(Buffer)

        const pdfDoc = await PDFDocument.load(buffer)
        expect(pdfDoc.getPageCount()).toBe(1)
    })

    it('handles empty content', async () => {
        const buffer = await generateDocumentBuffer('', 'test.pdf', 'pdf')
        expect(buffer).toBeInstanceOf(Buffer)

        const pdfDoc = await PDFDocument.load(buffer)
        expect(pdfDoc.getPageCount()).toBe(1)
    })

    it('handles markdown tables', async () => {
        const md = '# Table Report\n\n| Product | Price | Qty |\n|---------|-------|-----|\n| Widget | $10 | 5 |\n| Gadget | $25 | 3 |'
        const buffer = await generateDocumentBuffer(md, 'test.pdf', 'pdf')

        const pdfDoc = await PDFDocument.load(buffer)
        expect(pdfDoc.getPageCount()).toBeGreaterThanOrEqual(1)
    })
})

// ---------------------------------------------------------------------------
// RTF generation
// ---------------------------------------------------------------------------

describe('generateDocumentBuffer - rtf', () => {
    it('generates valid RTF content', async () => {
        const md = '# Title\n\nSome text.\n\n## Heading 2\n\n- bullet'
        const buffer = await generateDocumentBuffer(md, 'test.rtf', 'rtf')

        expect(buffer).toBeInstanceOf(Buffer)
        const text = buffer.toString('utf-8')
        expect(text).toMatch(/^\{\\rtf1/)
        expect(text).toMatch(/\}$/)
    })

    it('escapes special RTF characters', async () => {
        const content = 'Curly braces { } and backslash \\ in text'
        const buffer = await generateDocumentBuffer(content, 'test.rtf', 'rtf')
        const text = buffer.toString('utf-8')
        expect(text).toContain('\\{')
        expect(text).toContain('\\}')
        expect(text).toContain('\\\\')
    })

    it('handles unicode characters with RTF escapes', async () => {
        const content = 'Price: \u20AC100 (\u00A3 or \u00A5)'
        const buffer = await generateDocumentBuffer(content, 'test.rtf', 'rtf')
        const text = buffer.toString('utf-8')
        expect(text).toContain('\\u8364?') // Euro sign
    })

    it('handles tables in RTF', async () => {
        const md = '| A | B |\n|---|---|\n| 1 | 2 |'
        const buffer = await generateDocumentBuffer(md, 'test.rtf', 'rtf')
        const text = buffer.toString('utf-8')
        expect(text).toContain('\\trowd')
        expect(text).toContain('\\cell')
    })

    it('handles empty content', async () => {
        const buffer = await generateDocumentBuffer('', 'test.rtf', 'rtf')
        const text = buffer.toString('utf-8')
        expect(text).toMatch(/^\{\\rtf1/)
    })
})

// ---------------------------------------------------------------------------
// Text-based formats (passthrough)
// ---------------------------------------------------------------------------

describe('generateDocumentBuffer - text formats', () => {
    it('returns UTF-8 buffer for plain text', async () => {
        const content = 'Hello world'
        const buffer = await generateDocumentBuffer(content, 'test.txt', 'text')
        expect(buffer.toString('utf-8')).toBe(content)
    })

    it('returns UTF-8 buffer for markdown', async () => {
        const content = '# Hello\n\nWorld'
        const buffer = await generateDocumentBuffer(content, 'test.md', 'markdown')
        expect(buffer.toString('utf-8')).toBe(content)
    })

    it('returns UTF-8 buffer for JSON', async () => {
        const content = '{"key": "value"}'
        const buffer = await generateDocumentBuffer(content, 'test.json', 'json')
        expect(buffer.toString('utf-8')).toBe(content)
    })

    it('returns UTF-8 buffer for HTML', async () => {
        const content = '<html><body>Hello</body></html>'
        const buffer = await generateDocumentBuffer(content, 'test.html', 'html')
        expect(buffer.toString('utf-8')).toBe(content)
    })

    it('returns UTF-8 buffer for CSV (no binary conversion)', async () => {
        const content = 'a,b\n1,2'
        const buffer = await generateDocumentBuffer(content, 'test.csv', 'csv')
        expect(buffer.toString('utf-8')).toBe(content)
    })

    it('unknown format treated as text', async () => {
        const content = 'some content'
        const buffer = await generateDocumentBuffer(content, 'test.xyz', 'xyz')
        expect(buffer.toString('utf-8')).toBe(content)
    })
})

// ---------------------------------------------------------------------------
// Format inference from extension
// ---------------------------------------------------------------------------

describe('generateDocumentBuffer - format inference', () => {
    it('infers xlsx from .xlsx extension', async () => {
        const csv = 'A,B\n1,2'
        const buffer = await generateDocumentBuffer(csv, 'data.xlsx', '')
        // Should be a valid ZIP (xlsx)
        expect(buffer[0]).toBe(0x50)
        expect(buffer[1]).toBe(0x4B)
    })

    it('infers docx from .docx extension', async () => {
        const buffer = await generateDocumentBuffer('Hello', 'doc.docx', '')
        expect(buffer[0]).toBe(0x50)
        expect(buffer[1]).toBe(0x4B)
    })

    it('infers pdf from .pdf extension', async () => {
        const buffer = await generateDocumentBuffer('Hello', 'doc.pdf', '')
        const pdfDoc = await PDFDocument.load(buffer)
        expect(pdfDoc.getPageCount()).toBe(1)
    })
})

// ---------------------------------------------------------------------------
// Content size limits
// ---------------------------------------------------------------------------

describe('content size limits', () => {
    it('rejects oversized content for docx', async () => {
        const huge = 'x'.repeat(6 * 1024 * 1024)
        await expect(generateDocumentBuffer(huge, 'big.docx', 'docx'))
            .rejects.toThrow(/Content too large/)
    })

    it('rejects oversized content for pptx', async () => {
        const huge = 'x'.repeat(6 * 1024 * 1024)
        await expect(generateDocumentBuffer(huge, 'big.pptx', 'pptx'))
            .rejects.toThrow(/Content too large/)
    })

    it('rejects oversized content for pdf', async () => {
        const huge = 'x'.repeat(6 * 1024 * 1024)
        await expect(generateDocumentBuffer(huge, 'big.pdf', 'pdf'))
            .rejects.toThrow(/Content too large/)
    })

    it('allows large text-based content (no limit)', async () => {
        const large = 'x'.repeat(6 * 1024 * 1024)
        const buffer = await generateDocumentBuffer(large, 'big.txt', 'text')
        expect(buffer.length).toBe(6 * 1024 * 1024)
    })
})

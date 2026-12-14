import { ActivepiecesError, ErrorCode } from '@activepieces/shared'

const SUPPORTED_MIME_TYPES = [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint',
    'text/plain',
    'text/markdown',
    'text/csv',
    'application/json',
    'application/xml',
    'text/xml',
]

export const documentParserService = {
    isSupportedMimeType(mimeType: string): boolean {
        return SUPPORTED_MIME_TYPES.includes(mimeType)
    },

    async parse(params: {
        data: Buffer
        mimeType: string
        fileName: string
    }): Promise<string> {
        const { data, mimeType, fileName } = params

        switch (mimeType) {
            case 'application/pdf':
                return parsePdf(data)
            case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
            case 'application/msword':
                return parseDocx(data)
            case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
            case 'application/vnd.ms-excel':
                return parseXlsx(data)
            case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
            case 'application/vnd.ms-powerpoint':
                return parsePptx(data)
            case 'text/plain':
            case 'text/markdown':
            case 'text/csv':
                return data.toString('utf-8')
            case 'application/json':
                return parseJson(data)
            case 'application/xml':
            case 'text/xml':
                return data.toString('utf-8')
            default:
                throw new ActivepiecesError({
                    code: ErrorCode.VALIDATION,
                    params: {
                        message: `Unsupported file type: ${mimeType}. Supported types: PDF, DOCX, XLSX, PPTX, CSV, TXT, MD, JSON, XML`,
                    },
                })
        }
    },
}

async function parsePdf(data: Buffer): Promise<string> {
    const pdfParse = await import('pdf-parse')
    const result = await pdfParse.default(data)
    return result.text
}

async function parseDocx(data: Buffer): Promise<string> {
    const mammoth = await import('mammoth')
    const result = await mammoth.extractRawText({ buffer: data })
    return result.value
}

async function parseXlsx(data: Buffer): Promise<string> {
    const XLSX = await import('xlsx')
    const workbook = XLSX.read(data, { type: 'buffer' })
    const parts: string[] = []

    for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName]
        // Convert to CSV for easy LLM consumption
        const csv = XLSX.utils.sheet_to_csv(sheet)
        if (csv.trim()) {
            parts.push(`--- Sheet: ${sheetName} ---\n${csv}`)
        }
    }

    return parts.join('\n\n')
}

async function parsePptx(data: Buffer): Promise<string> {
    // PPTX files are ZIP archives with XML content
    const JSZip = await import('jszip')
    const zip = await JSZip.default.loadAsync(data)
    const parts: string[] = []

    // Slide files are at ppt/slides/slide1.xml, slide2.xml, etc.
    const slideEntries = Object.keys(zip.files)
        .filter(name => /^ppt\/slides\/slide\d+\.xml$/.test(name))
        .sort((a, b) => {
            const numA = parseInt(a.match(/slide(\d+)/)?.[1] ?? '0')
            const numB = parseInt(b.match(/slide(\d+)/)?.[1] ?? '0')
            return numA - numB
        })

    for (const slidePath of slideEntries) {
        const xml = await zip.files[slidePath].async('text')
        // Extract all text content from XML tags (strip XML markup)
        const text = xml
            .replace(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g, '$1 ')
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .replace(/\s+/g, ' ')
            .trim()
        if (text) {
            const slideNum = slidePath.match(/slide(\d+)/)?.[1] ?? '?'
            parts.push(`--- Slide ${slideNum} ---\n${text}`)
        }
    }

    return parts.join('\n\n')
}

function parseJson(data: Buffer): string {
    const text = data.toString('utf-8')
    // Validate it's actually JSON, then return pretty-printed for LLM readability
    try {
        const parsed = JSON.parse(text)
        return JSON.stringify(parsed, null, 2)
    }
    catch {
        return text
    }
}

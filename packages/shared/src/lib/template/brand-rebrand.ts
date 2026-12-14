export const EXPORT_PIECE_BRAND = '@thinkfleet'
export const INTERNAL_PIECE_BRAND = '@activepieces'

const EXPORT_PIECE_PREFIX = `${EXPORT_PIECE_BRAND}/piece-`
const INTERNAL_PIECE_PREFIX = `${INTERNAL_PIECE_BRAND}/piece-`

function rewriteString(value: string, from: string, to: string): string {
    return value.startsWith(from) ? `${to}${value.slice(from.length)}` : value
}

function deepRewrite<T>(value: T, from: string, to: string): T {
    if (typeof value === 'string') {
        return rewriteString(value, from, to) as unknown as T
    }
    if (Array.isArray(value)) {
        return value.map((item) => deepRewrite(item, from, to)) as unknown as T
    }
    if (value !== null && typeof value === 'object') {
        const out: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
            out[k] = deepRewrite(v, from, to)
        }
        return out as unknown as T
    }
    return value
}

export const templateBrand = {
    applyExportBrand<T>(template: T): T {
        return deepRewrite(template, INTERNAL_PIECE_PREFIX, EXPORT_PIECE_PREFIX)
    },
    normalizeImportBrand<T>(template: T): T {
        return deepRewrite(template, EXPORT_PIECE_PREFIX, INTERNAL_PIECE_PREFIX)
    },
}

import { McpBuiltInProviderId, McpServiceCategory, PIECE_TO_PROVIDER } from './mcp-built-in-service'

export function hasBuiltInProvider(pieceName: string): boolean {
    return pieceName in PIECE_TO_PROVIDER
}

export function getProviderForPiece(pieceName: string): { category: McpServiceCategory, providerId: McpBuiltInProviderId } | null {
    return PIECE_TO_PROVIDER[pieceName] ?? null
}

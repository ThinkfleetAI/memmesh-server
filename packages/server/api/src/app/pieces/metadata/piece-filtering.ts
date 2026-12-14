import { PieceMetadataSchema } from './piece-metadata-entity'

/**
 * Enterprise piece filtering utilities.
 * Open-source edition: no filtering is applied — all pieces
 * are returned and nothing is marked as filtered.
 */
export const enterpriseFilteringUtils = {
    async filter(opts: {
        pieces: PieceMetadataSchema[]
        platformId?: string
        includeHidden?: boolean
        projectId?: string
    }): Promise<PieceMetadataSchema[]> {
        return opts.pieces
    },

    async isFiltered(_opts: {
        piece: PieceMetadataSchema
        projectId: string | undefined
        platformId: string | undefined
    }): Promise<boolean> {
        return false
    },
}

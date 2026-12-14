export type ChunkResult = {
    content: string
    chunkIndex: number
}

export const chunkingService = {
    chunk(params: {
        text: string
        chunkSize: number
        chunkOverlap: number
    }): ChunkResult[] {
        const { text, chunkSize, chunkOverlap } = params

        if (text.length === 0) {
            return []
        }

        if (text.length <= chunkSize) {
            return [{ content: text.trim(), chunkIndex: 0 }]
        }

        const paragraphs = text.split(/\n\s*\n/)
        const chunks: ChunkResult[] = []
        let currentChunk = ''
        let chunkIndex = 0

        for (const paragraph of paragraphs) {
            const trimmed = paragraph.trim()
            if (trimmed.length === 0) continue

            const wouldBe = currentChunk.length === 0
                ? trimmed
                : currentChunk + '\n\n' + trimmed

            if (wouldBe.length > chunkSize && currentChunk.length > 0) {
                chunks.push({
                    content: currentChunk.trim(),
                    chunkIndex,
                })
                chunkIndex++

                if (chunkOverlap > 0 && currentChunk.length > chunkOverlap) {
                    const overlapText = currentChunk.slice(-chunkOverlap)
                    currentChunk = overlapText + '\n\n' + trimmed
                }
                else {
                    currentChunk = trimmed
                }
            }
            else {
                currentChunk = wouldBe
            }

            // Handle single paragraphs longer than chunkSize
            while (currentChunk.length > chunkSize * 1.5) {
                const splitPoint = findSplitPoint(currentChunk, chunkSize)
                chunks.push({
                    content: currentChunk.slice(0, splitPoint).trim(),
                    chunkIndex,
                })
                chunkIndex++

                const overlapStart = Math.max(0, splitPoint - chunkOverlap)
                currentChunk = currentChunk.slice(overlapStart)
            }
        }

        if (currentChunk.trim().length > 0) {
            chunks.push({
                content: currentChunk.trim(),
                chunkIndex,
            })
        }

        return chunks
    },
}

function findSplitPoint(text: string, targetSize: number): number {
    // Try to split at sentence boundary
    const sentenceEnd = text.lastIndexOf('. ', targetSize)
    if (sentenceEnd > targetSize * 0.5) {
        return sentenceEnd + 2
    }

    // Fall back to word boundary
    const wordEnd = text.lastIndexOf(' ', targetSize)
    if (wordEnd > targetSize * 0.5) {
        return wordEnd + 1
    }

    // Last resort: split at target size
    return targetSize
}

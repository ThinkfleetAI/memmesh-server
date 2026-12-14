import { createPiece, PieceAuth } from '@activepieces/pieces-framework'
import { PieceCategory } from '@activepieces/shared'
import { ingestMemory } from './lib/actions/ingest-memory'
import { observeMemory } from './lib/actions/observe-memory'
import { onMemoryEvent } from './lib/triggers/on-memory-event'

export const memmesh = createPiece({
  displayName: 'MemMesh',
  description:
    'Read from and write to a MemMesh memory brain — ingest events from other systems into memory, and trigger flows when the brain emits an event.',
  // No connection: a MemMesh flow runs inside the platform and authenticates to
  // itself via the engine execution context (see lib/common MemmeshServer).
  auth: PieceAuth.None(),
  minimumSupportedRelease: '0.36.1',
  logoUrl: 'https://cdn.activepieces.com/pieces/memmesh.png',
  categories: [PieceCategory.ARTIFICIAL_INTELLIGENCE],
  authors: ['thinkfleet'],
  actions: [ingestMemory, observeMemory],
  triggers: [onMemoryEvent],
})

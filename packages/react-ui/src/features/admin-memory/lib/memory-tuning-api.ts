import { api } from '@/lib/api';

// ─── Retrieval tuning ("fine-tune the engine on your data") ─────────
// The five-signal blend that ranks retrieval. Editable from the Tuning page;
// saved values are normalized server-side and applied to the next search.

export type RetrievalWeights = {
  keyword: number;
  semantic: number;
  recency: number;
  confidence: number;
  importance: number;
  sampleCount: number;
};

export type RetrievalWeightsInput = Omit<RetrievalWeights, 'sampleCount'>;

export const WEIGHT_KEYS = [
  'keyword',
  'semantic',
  'recency',
  'confidence',
  'importance',
] as const;

export type WeightKey = (typeof WEIGHT_KEYS)[number];

/** The shipped prior (matches the engine's Weights::default). Used for reset. */
export const DEFAULT_WEIGHTS: RetrievalWeightsInput = {
  keyword: 0.35,
  semantic: 0.3,
  recency: 0.13,
  confidence: 0.1,
  importance: 0.12,
};

export const WEIGHT_LABELS: Record<WeightKey, { label: string; help: string }> =
  {
    keyword: {
      label: 'Keyword',
      help: 'Exact word/phrase overlap with the query.',
    },
    semantic: {
      label: 'Semantic',
      help: 'Meaning-based (vector + reranker) relevance.',
    },
    recency: {
      label: 'Recency',
      help: 'How recently the memory was learned or occurred.',
    },
    confidence: { label: 'Confidence', help: 'How trustworthy the memory is.' },
    importance: {
      label: 'Importance',
      help: 'Model-scored salience of the memory.',
    },
  };

const base = (projectId: string) =>
  `/v1/projects/${projectId}/admin/memory/retrieval-weights`;

export const memoryTuningApi = {
  get(projectId: string): Promise<RetrievalWeights> {
    return api.get<RetrievalWeights>(base(projectId));
  },
  save(
    projectId: string,
    body: RetrievalWeightsInput
  ): Promise<RetrievalWeights> {
    return api.put<RetrievalWeights, RetrievalWeightsInput>(
      base(projectId),
      body
    );
  },
};

/** Normalize a weight set to sum 1 (mirrors the server) for the live preview. */
export function normalizeWeights(
  w: RetrievalWeightsInput
): RetrievalWeightsInput {
  const sum = WEIGHT_KEYS.reduce((s, k) => s + (w[k] || 0), 0);
  if (sum <= 0) return { ...DEFAULT_WEIGHTS };
  return WEIGHT_KEYS.reduce(
    (acc, k) => ({ ...acc, [k]: w[k] / sum }),
    {} as RetrievalWeightsInput
  );
}

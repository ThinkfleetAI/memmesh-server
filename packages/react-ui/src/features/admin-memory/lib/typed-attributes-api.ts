import { api } from '@/lib/api';

/**
 * Typed-attribute admin API — structured/numeric data the engine reasons over
 * (range queries, thresholds, trajectories) instead of opaque metadata JSON.
 *
 * Thin wrapper over the `/memory-typed` REST surface, which proxies the Rust
 * engine's typed-attribute RPCs.
 */

export type AttributeDataType = 'numeric' | 'categorical' | 'temporal' | 'boolean';
export type ObservationStatus = 'accepted' | 'quarantined';

export type AttributeDef = {
  id: string;
  platformId?: string;
  projectId?: string;
  attributeKey: string;
  dataType: AttributeDataType;
  unit?: string;
  minValid?: number;
  maxValid?: number;
  required: boolean;
  metadataJson?: string;
};

export type RegisterAttributeRequest = {
  attributeKey: string;
  dataType: AttributeDataType;
  unit?: string;
  minValid?: number;
  maxValid?: number;
  required?: boolean;
  metadata?: unknown;
};

export type TypedObservationInput = {
  id?: string;
  attributeKey: string;
  subjectKind: string;
  subjectExternalId: string;
  valueNumeric?: number;
  valueText?: string;
  valueBool?: boolean;
  valueTs?: string;
  observedAt: string;
  source?: string;
  trust?: number;
};

export type TypedObservation = TypedObservationInput & {
  id: string;
  qualityScore?: number;
  status?: ObservationStatus;
};

export type IngestReport = {
  accepted: number;
  quarantined: number;
  duplicates: number;
  quarantineReasons: Record<string, string>;
};

export type Accumulator = {
  subjectKind: string;
  subjectExternalId: string;
  attributeKey: string;
  count: number;
  sum: number;
  sumSq: number;
  minVal?: number;
  maxVal?: number;
  lastVal?: number;
  lastObservedAt?: string;
  cumulative: number;
  ewma?: number;
  ewmaVar?: number;
  mean?: number;
  variance?: number;
  stddev?: number;
};

export type QueryObservationsParams = {
  subjectKind?: string;
  subjectExternalId?: string;
  attributeKey?: string;
  since?: string;
  until?: string;
  minValue?: number;
  maxValue?: number;
  status?: ObservationStatus;
  limit?: number;
  offset?: number;
};

export type AccumulatorParams = {
  subjectKind: string;
  subjectExternalId: string;
  attributeKey: string;
};

const base = (projectId: string) => `/v1/projects/${projectId}/memory-typed`;

export const typedAttributesApi = {
  async listAttributes(projectId: string): Promise<AttributeDef[]> {
    return api.get<AttributeDef[]>(`${base(projectId)}/attributes`);
  },

  async registerAttribute(
    projectId: string,
    body: RegisterAttributeRequest,
  ): Promise<AttributeDef> {
    return api.post<AttributeDef>(`${base(projectId)}/attributes`, body);
  },

  async ingest(
    projectId: string,
    observations: TypedObservationInput[],
  ): Promise<IngestReport> {
    return api.post<IngestReport>(`${base(projectId)}/observations`, {
      observations,
    });
  },

  async queryObservations(
    projectId: string,
    params: QueryObservationsParams = {},
  ): Promise<TypedObservation[]> {
    return api.get<TypedObservation[]>(`${base(projectId)}/observations`, params);
  },

  async accumulator(
    projectId: string,
    params: AccumulatorParams,
  ): Promise<Accumulator> {
    return api.get<Accumulator>(`${base(projectId)}/accumulator`, params);
  },
};

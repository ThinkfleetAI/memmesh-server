import {
  ClawdbotMemoryItem,
  GenerateOfferCopyResponse,
  LatticeContextBundle,
  SendWinbackRequest,
  SendWinbackResponse,
} from '@activepieces/shared';

import { api } from '@/lib/api';

/**
 * Lattice — react-ui api client.
 *
 * Wraps the controller endpoints registered at
 * /v1/projects/:projectId/lattice. Mirrors the request/response shapes
 * the backend ships so the UI can call them with autocomplete.
 */

export interface ListContactPatternsResponse {
  data: ClawdbotMemoryItem[];
  next: string | null;
}

export const latticeApi = {
  /**
   * Cursor-paginated list of behavior patterns for a single contact.
   * `cursor` is the opaque `next` value returned by a prior page.
   */
  async listContactPatterns(
    projectId: string,
    contactId: string,
    params: {
      activeOnly?: boolean;
      limit?: number;
      cursor?: string;
    } = {},
  ): Promise<ListContactPatternsResponse> {
    return api.get<ListContactPatternsResponse>(
      `/v1/projects/${projectId}/lattice/contacts/${contactId}/patterns`,
      params,
    );
  },

  /**
   * Per-contact context bundle — active patterns + recent events +
   * recent memories + entity/edge subgraph. Single round-trip.
   */
  async getContactContext(
    projectId: string,
    contactId: string,
    params: {
      asOf?: string;
      eventsLimit?: number;
      memoriesLimit?: number;
      graphHops?: number;
    } = {},
  ): Promise<LatticeContextBundle> {
    return api.get<LatticeContextBundle>(
      `/v1/projects/${projectId}/lattice/contacts/${contactId}/context`,
      params,
    );
  },

  /**
   * Ask the platform LLM to generate three winback message-copy
   * variants (concise / friendly / urgent) for a pattern_break event.
   * Server batches all three into one LLM call. Rate-limited to
   * 10/min/IP server-side to bound LLM token spend.
   */
  async generateOfferCopy(
    projectId: string,
    eventId: string,
  ): Promise<GenerateOfferCopyResponse> {
    return api.post<GenerateOfferCopyResponse>(
      `/v1/projects/${projectId}/lattice/offer-copy`,
      { eventId },
    );
  },

  /**
   * Send the chosen winback variant. Routes server-side through the
   * project's pattern_break engagement rule (delivery flow + opt-out
   * + dispatch logging) — no parallel send pipeline. Idempotent on
   * eventId; the same call after a successful send returns the prior
   * record with `alreadySent: true`.
   */
  async sendWinback(
    projectId: string,
    eventId: string,
    body: SendWinbackRequest,
  ): Promise<SendWinbackResponse> {
    return api.post<SendWinbackResponse>(
      `/v1/projects/${projectId}/lattice/break-events/${eventId}/send`,
      body,
    );
  },
};

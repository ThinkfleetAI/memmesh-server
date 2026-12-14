import { api } from './api';
import {
  SeekPage,
  WaitlistSignup,
  WaitlistSignupStatus,
} from '@activepieces/shared';

export const waitlistApi = {
  list(params: {
    status?: WaitlistSignupStatus;
    cursor?: string;
    limit?: number;
  }): Promise<SeekPage<WaitlistSignup>> {
    return api.get<SeekPage<WaitlistSignup>>('/v1/waitlist', params);
  },

  stats(): Promise<{
    pending: number;
    invited: number;
    joined: number;
    total: number;
  }> {
    return api.get('/v1/waitlist/stats');
  },

  updateStatus(
    id: string,
    status: WaitlistSignupStatus,
  ): Promise<WaitlistSignup> {
    return api.patch<WaitlistSignup>(`/v1/waitlist/${id}`, { status });
  },

  delete(id: string): Promise<void> {
    return api.delete<void>(`/v1/waitlist/${id}`);
  },
};

import { ErrorCode } from '@activepieces/shared';
import { t } from 'i18next';
import { toast } from 'sonner';

import { api } from '@/lib/api';

/**
 * Surface a failed tuning save.
 *
 * Both tuning writes (retrieval weights and engine defaults) are gated on the
 * `memory.tuning` entitlement, so the expected failure is a FEATURE_DISABLED
 * 403 from a plan that doesn't carry it. There is no global mutation error
 * handler in this app — without this, the save just fails silently and the user
 * is left staring at an unchanged form.
 */
export function toastTuningError(error: unknown): void {
  if (api.isApError(error, ErrorCode.FEATURE_DISABLED)) {
    toast.error(t('Fine-tuning is not on your plan'), {
      description: t(
        'Saving retrieval weights and engine defaults requires the Pro plan or above. Reading them is always free.',
      ),
    });
    return;
  }
  toast.error(t('Could not save'), {
    description: t('Something went wrong. Please try again.'),
  });
}

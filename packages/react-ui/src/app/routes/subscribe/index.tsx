import { t } from 'i18next';
import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

const PRICING_URL = 'https://memmesh.ai/pricing';

type SubscribeResponse = {
  ok: boolean;
  portalUrl: string | null;
  error?: string;
};

/**
 * /subscribe?plan=<lago-code>
 *
 * The self-serve checkout handoff for MemMesh (Lago-based). Flow:
 *  - not signed in  → /sign-up?plan=… (create the account first; sign-up routes
 *                     back here on success, preserving the plan)
 *  - signed in      → POST /v1/memory-billing/subscribe → creates/updates the
 *                     Lago subscription and returns the Lago customer-portal URL
 *                     (Stripe-backed) for payment-method collection on paid
 *                     plans. Free plans need no payment and land in the app.
 *
 * No extra clicks: a marketing pricing card links straight here.
 */
const SubscribePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const planCode = searchParams.get('plan') ?? '';
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;

    if (!planCode) {
      window.location.href = PRICING_URL;
      return;
    }

    // Create the account first for anonymous visitors; sign-up redirects back
    // to /subscribe?plan=… on success.
    if (!authenticationSession.isLoggedIn()) {
      window.location.href = `/sign-up?plan=${encodeURIComponent(planCode)}`;
      return;
    }

    api
      .post<SubscribeResponse>('/v1/memory-billing/subscribe', { planCode })
      .then((res) => {
        if (res.ok && res.portalUrl) {
          window.location.href = res.portalUrl;
          return;
        }
        if (res.ok) {
          // Free plan — no payment needed; into the app.
          window.location.href = '/';
          return;
        }
        started.current = false;
        setError(res.error ?? t('Could not start the subscription. Please try again.'));
      })
      .catch((e: Error) => {
        started.current = false;
        setError(e.message || t('Could not start the subscription. Please try again.'));
      });
  }, [planCode]);

  return (
    <div className="mx-auto flex h-screen flex-col items-center justify-center gap-3">
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : (
        <>
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t('Setting up your plan…')}</p>
        </>
      )}
    </div>
  );
};

SubscribePage.displayName = 'SubscribePage';

export { SubscribePage };

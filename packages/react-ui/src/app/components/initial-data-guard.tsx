import { Suspense, useEffect, useState } from 'react';

import { useEmbedding } from '@/components/embed-provider';
import { authenticationSession } from '@/lib/authentication-session';

import { LoadingScreen } from '../../components/ui/loading-screen';

type InitialDataGuardProps = {
  children: React.ReactNode;
};

/**
 * Before rendering routes, attempt cross-app session hydration.
 *
 * If the user signed in on a sibling .thinkfleet.ai app (e.g. growth or shield),
 * the backend set an HttpOnly cookie at the parent domain. Calling
 * /v1/authn/session lets us exchange that cookie for a full AuthenticationResponse
 * which populates localStorage — after this, the rest of the app works as if the
 * user had signed in locally.
 *
 * If no token in localStorage and no cookie session, the hydration call returns
 * 401 and we proceed — the user will land on /sign-in as before.
 */
export const InitialDataGuard = ({ children }: InitialDataGuardProps) => {
  const { embedState } = useEmbedding();
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const existing = authenticationSession.getToken();
    if (existing && !authenticationSession.isJwtExpired(existing)) {
      setHydrated(true);
      return;
    }
    authenticationSession.hydrateFromCookie().finally(() => setHydrated(true));
  }, []);

  if (!hydrated) {
    return <LoadingScreen brightSpinner={embedState.useDarkBackground} />;
  }

  return (
    <Suspense
      fallback={
        <LoadingScreen
          brightSpinner={embedState.useDarkBackground}
        ></LoadingScreen>
      }
    >
      {children}
    </Suspense>
  );
};

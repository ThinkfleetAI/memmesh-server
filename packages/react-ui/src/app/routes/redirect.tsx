import { ErrorCode } from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { LoadingScreen } from '@/components/ui/loading-screen';
import { internalErrorToast } from '@/components/ui/sonner';
import { flagsHooks } from '@/hooks/flags-hooks';
import { api } from '@/lib/api';
import { authenticationApi } from '@/lib/authentication-api';
import { authenticationSession } from '@/lib/authentication-session';
import {
  FROM_QUERY_PARAM,
  LOGIN_QUERY_PARAM,
  PROVIDER_NAME_QUERY_PARAM,
  STATE_QUERY_PARAM,
} from '@/lib/navigation-utils';

const REDIRECT_SCHEME_PARAM = 'redirectScheme';

const RedirectPage: React.FC = React.memo(() => {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const hasCheckedParams = useRef(false);
  useEffect(() => {
    if (hasCheckedParams.current) {
      return;
    }
    console.log('redirection works, redirecting....');
    hasCheckedParams.current = true;
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    const state = tryParseState(params.get(STATE_QUERY_PARAM));
    if (state && state[LOGIN_QUERY_PARAM] && code) {
      const providerName = state[PROVIDER_NAME_QUERY_PARAM];
      const from = state[FROM_QUERY_PARAM];
      const redirectScheme = state[REDIRECT_SCHEME_PARAM];
      const serverState = state.serverState as string | undefined;
      const handleThirdPartyLogin = async () => {
        try {
          const data = await authenticationApi.claimThirdPartyRequest({
            providerName,
            code,
            ...(serverState ? { state: serverState } : {}),
          });
          if (redirectScheme) {
            // Desktop/mobile app flow: redirect to custom scheme with token
            window.location.href = `${redirectScheme}://auth/callback?token=${encodeURIComponent(data.token)}`;
            return;
          }
          authenticationSession.saveResponse(data, false);
          queryClient.invalidateQueries({ queryKey: flagsHooks.queryKey });
          navigate(from);
        } catch (e) {
          if (redirectScheme) {
            // Desktop/mobile app flow: redirect with error
            const msg = e instanceof Error ? e.message : 'Authentication failed';
            window.location.href = `${redirectScheme}://auth/callback?error=${encodeURIComponent(msg)}`;
            return;
          }
          if (
            api.isError(e) &&
            (e.response?.data as { code: ErrorCode })?.code ===
              ErrorCode.INVITATION_ONLY_SIGN_UP
          ) {
            toast(t('Invitation only sign up'), {
              description: t(
                'Please ask your administrator to add you to the organization.',
              ),
            });
          } else {
            internalErrorToast();
          }
          console.error(e);

          // Set flag to prevent auto-redirect loop back to OIDC
          sessionStorage.setItem('oidc_login_error', 'true');
          navigate('/sign-in');
        }
      };
      handleThirdPartyLogin();
    }

    if (window.opener && code) {
      window.opener.postMessage(
        {
          code: code,
        },
        window.location.origin,
      );
    }
    if (!window.opener && !code) {
      navigate('/');
    }
  }, [location.search]);

  return <LoadingScreen />;
});

RedirectPage.displayName = 'RedirectPage';
const tryParseState = (state: string | null) => {
  if (!state) {
    return null;
  }
  try {
    return JSON.parse(state);
  } catch (e) {
    return null;
  }
};
export { RedirectPage };

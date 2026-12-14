import { ApFlagId, ThirdPartyAuthnProviderEnum } from '@activepieces/shared';
import { Loader2 } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { flagsHooks } from '@/hooks/flags-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import {
  FROM_QUERY_PARAM,
  LOGIN_QUERY_PARAM,
  PROVIDER_NAME_QUERY_PARAM,
  STATE_QUERY_PARAM,
  useRedirectAfterLogin,
} from '@/lib/navigation-utils';

import { authenticationApi } from '../../../lib/authentication-api';

import { SignInForm } from './sign-in-form';
import { SignUpForm } from './sign-up-form';

const OIDC_LOGOUT_ATTEMPTED_KEY = 'oidc_logout_attempted';
const OIDC_LOGIN_ERROR_KEY = 'oidc_login_error';

const AuthFormTemplate = React.memo(
  ({ form }: { form: 'signin' | 'signup' }) => {
    const token = authenticationSession.getToken();
    const redirectAfterLogin = useRedirectAfterLogin();
    const [searchParams] = useSearchParams();
    const [showLocalForm, setShowLocalForm] = useState(false);
    const [showCheckYourEmailNote, setShowCheckYourEmailNote] = useState(false);
    const hasStartedRedirect = useRef(false);

    const { data: thirdPartyProviders } = flagsHooks.useFlag<
      Record<string, boolean>
    >(ApFlagId.THIRD_PARTY_AUTH_PROVIDERS_TO_SHOW_MAP);

    const oidcEnabled = thirdPartyProviders?.oidc === true;

    useEffect(() => {
      if (token) {
        redirectAfterLogin();
        return;
      }

      // Once we've decided to show the form, don't auto-redirect again
      // even if the effect re-fires due to dependency changes
      if (showLocalForm || hasStartedRedirect.current) {
        return;
      }

      if (thirdPartyProviders === undefined) {
        return;
      }

      if (!oidcEnabled) {
        setShowLocalForm(true);
        return;
      }

      // After OIDC logout redirect, show the sign-in form instead of
      // auto-redirecting back to the OIDC provider
      const wasLogout = sessionStorage.getItem(OIDC_LOGOUT_ATTEMPTED_KEY);
      if (wasLogout) {
        sessionStorage.removeItem(OIDC_LOGOUT_ATTEMPTED_KEY);
        setShowLocalForm(true);
        return;
      }

      // After a login error, show the sign-in form instead of looping
      const hadLoginError = sessionStorage.getItem(OIDC_LOGIN_ERROR_KEY);
      if (hadLoginError) {
        sessionStorage.removeItem(OIDC_LOGIN_ERROR_KEY);
        setShowLocalForm(true);
        return;
      }

      hasStartedRedirect.current = true;

      const from = searchParams.get(FROM_QUERY_PARAM) || '/flows';
      const state = {
        [PROVIDER_NAME_QUERY_PARAM]: ThirdPartyAuthnProviderEnum.OIDC,
        [FROM_QUERY_PARAM]: from,
        [LOGIN_QUERY_PARAM]: 'true',
      };

      authenticationApi
        .getFederatedAuthLoginUrl(ThirdPartyAuthnProviderEnum.OIDC)
        .then(({ loginUrl, state: serverState }) => {
          if (loginUrl) {
            const url = new URL(loginUrl);
            url.searchParams.set(STATE_QUERY_PARAM, JSON.stringify({
              ...state,
              ...(serverState ? { serverState } : {}),
            }));
            window.location.href = url.toString();
          } else {
            hasStartedRedirect.current = false;
            setShowLocalForm(true);
          }
        })
        .catch(() => {
          hasStartedRedirect.current = false;
          setShowLocalForm(true);
        });
    }, [token, redirectAfterLogin, searchParams, thirdPartyProviders, oidcEnabled, showLocalForm]);

    if (showLocalForm) {
      return form === 'signin' ? (
        <SignInForm />
      ) : (
        <SignUpForm
          showCheckYourEmailNote={showCheckYourEmailNote}
          setShowCheckYourEmailNote={setShowCheckYourEmailNote}
        />
      );
    }

    return (
      <div className="flex items-center justify-center min-h-[200px]">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  },
);

AuthFormTemplate.displayName = 'AuthFormTemplate';

export { AuthFormTemplate };

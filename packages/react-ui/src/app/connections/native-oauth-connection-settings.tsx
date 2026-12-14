import {
  PieceMetadataModel,
  PieceMetadataModelSummary,
} from '@activepieces/pieces-framework';
import {
  AppConnectionWithoutSensitiveData,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Shield } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { appConnectionsApi } from '@/features/connections/lib/api/app-connections';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

/**
 * NativeOAuthConnectionSection handles OAuth via our own Nango-style infrastructure.
 * Uses the /v1/projects/:projectId/oauth/initiate endpoint with the platform's
 * configured OAuth credentials (from Provider Registry).
 *
 * Differs from ComposioConnectionSection: no third-party dependency, uses our own
 * OAuth apps, records grantedScopes for audit, supports token revocation.
 */
export type RequiredConfigField = {
  name: string;
  label: string;
  description?: string;
  prefix?: string;
  suffix?: string;
  pattern?: string;
  example?: string;
};

type NativeOAuthConnectionSectionProps = {
  piece: PieceMetadataModelSummary | PieceMetadataModel;
  providerSlug: string;
  displayName: string;
  defaultScopes: string[];
  /** Per-provider fields the operator must fill in BEFORE OAuth — e.g.
   *  Shopify needs `subdomain` so the auth URL renders correctly.
   *  Sourced from providers.yaml's `connection_config` schema. Empty
   *  for providers that need no extra input. */
  requiredConfig?: RequiredConfigField[];
  setOpen: (
    open: boolean,
    connection?: AppConnectionWithoutSensitiveData,
  ) => void;
  onTryAnotherMethodButtonClicked: () => void;
  showTryAnotherMethodButton: boolean;
  /** Caller-controlled externalId for the resulting connection.
   *  Required for the platform pillar connections (GBP / calendar)
   *  that key off a magic externalId. */
  externalId?: string;
};

export function NativeOAuthConnectionSection({
  piece,
  providerSlug,
  displayName,
  defaultScopes,
  requiredConfig = [],
  setOpen,
  onTryAnotherMethodButtonClicked,
  showTryAnotherMethodButton,
  externalId,
}: NativeOAuthConnectionSectionProps) {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [configValues, setConfigValues] = useState<Record<string, string>>({});
  const queryClient = useQueryClient();

  // Validate that every required config field has a non-empty value
  // before the operator can click Connect — most common failure mode
  // is Shopify subdomain left blank → broken auth URL.
  const missingFields = requiredConfig.filter(
    (f) => !((configValues[f.name] ?? '').trim()),
  );
  const canConnect = missingFields.length === 0 && status !== 'connecting';

  const handleConnect = async () => {
    setStatus('connecting');
    setErrorMessage('');

    try {
      const projectId = authenticationSession.getProjectId();
      if (!projectId) {
        throw new Error('No project selected');
      }

      const callbackUrl = `${window.location.origin}/api/v1/oauth-callback`;

      // Pattern-match each filled config field. Sanitises common
      // operator mistakes — pasting a full URL into a "subdomain"
      // input — by stripping the configured prefix/suffix before
      // submission. The server still re-applies them via the YAML's
      // `${connectionConfig.X}` interpolation.
      const connectionConfig: Record<string, string> = {};
      for (const field of requiredConfig) {
        let value = (configValues[field.name] ?? '').trim();
        if (field.prefix && value.startsWith(field.prefix)) {
          value = value.slice(field.prefix.length);
        }
        if (field.suffix && value.endsWith(field.suffix)) {
          value = value.slice(0, -field.suffix.length);
        }
        if (field.pattern && !new RegExp(field.pattern).test(value)) {
          throw new Error(
            `Invalid ${field.label}. Expected format: ${field.example ?? field.pattern}.`,
          );
        }
        connectionConfig[field.name] = value;
      }

      // Snapshot existing connection IDs so we can detect a new one
      // server-side if the popup's postMessage gets blocked by browser
      // COOP (cross-origin auth bounces, e.g. Shopify, can null
      // `window.opener`). Without this, every successful OAuth shows
      // up as "Connection cancelled" in the UI.
      const beforePage = await appConnectionsApi.list({
        projectId,
        limit: 100,
      });
      const existingIds = new Set(beforePage.data.map((c) => c.id));

      const { authorizationUrl } = await api.post<{ authorizationUrl: string; sessionId: string }>(
        `/v1/projects/${projectId}/oauth/initiate`,
        {
          providerSlug,
          pieceName: piece.name,
          connectionDisplayName: piece.displayName,
          scopes: defaultScopes,
          callbackUrl,
          ...(requiredConfig.length > 0 ? { connectionConfig } : {}),
          ...(externalId ? { externalId } : {}),
        },
      );

      const winFeatures = [
        'resizable=no', 'toolbar=no', 'left=100', 'top=100',
        'scrollbars=no', 'menubar=no', 'status=no', 'directories=no',
        'location=no', 'width=600', 'height=800',
      ].join(', ');
      const popup = window.open(authorizationUrl, '_blank', winFeatures);
      if (!popup) {
        throw new Error('Popup blocked — allow popups for this site');
      }

      // Wait for the callback popup's postMessage. Previously the
      // closed-popup branch silently *resolved success* — this was the
      // QA "connections don't always work" bug: backend failed, popup
      // closed before postMessage arrived, UI optimistically called the
      // connection successful, then the operator wondered why their
      // connection wasn't there. Now popup-closed-without-message
      // resolves as cancelled/failed, not success.
      const result = await new Promise<{ success: boolean; error?: string; connectionId?: string }>((resolve) => {
        let resolved = false;
        const done = (r: { success: boolean; error?: string; connectionId?: string }) => {
          if (resolved) return;
          resolved = true;
          window.removeEventListener('message', listener);
          clearInterval(pollClosed);
          clearTimeout(timeout);
          resolve(r);
        };

        const listener = (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          if (event.data?.type === 'oauth_success') {
            done({ success: true, connectionId: event.data.connectionId });
          } else if (event.data?.type === 'oauth_error') {
            done({ success: false, error: event.data.error });
          }
        };
        window.addEventListener('message', listener);

        // Popup-closed without an oauth_success / oauth_error message
        // — could be cancellation, OR could be a COOP-broken
        // window.opener (the server-side OAuth actually succeeded but
        // postMessage silently no-op'd). 250ms grace lets any in-flight
        // postMessage land, then we verify against the server before
        // reporting cancellation.
        const pollClosed = setInterval(() => {
          if (popup.closed) {
            clearInterval(pollClosed);
            setTimeout(async () => {
              if (resolved) return;
              try {
                const afterPage = await appConnectionsApi.list({
                  projectId,
                  limit: 100,
                });
                const newest = afterPage.data.find((c) => !existingIds.has(c.id));
                if (newest) {
                  done({ success: true, connectionId: newest.id });
                  return;
                }
              }
              catch {
                // fall through to cancelled
              }
              done({ success: false, error: 'cancelled' });
            }, 250);
          }
        }, 500);

        // Hard timeout after 5 minutes for the auth dance itself.
        const timeout = setTimeout(() => {
          done({ success: false, error: 'timeout' });
        }, 300000);
      });

      if (!result.success) {
        // Map known error codes to operator-friendly copy. Unknown
        // strings pass through as-is.
        const friendly = (() => {
          switch (result.error) {
            case 'cancelled':
              return 'Connection cancelled — close the popup only after you finish authorising.';
            case 'timeout':
              return 'Connection timed out. Try again — if you saw a permission screen and approved, it may have stalled in the popup.';
            case 'access_denied':
              return 'Authorisation denied by the provider. If unintended, try again and approve the requested scopes.';
            case 'invalid_scope':
              return 'The requested permissions were rejected. This usually means a scope mismatch — contact support to verify the integration config.';
            case 'invalid_client':
              return 'OAuth credentials are misconfigured. Contact support.';
            default:
              return result.error ?? 'Connection failed';
          }
        })();
        throw new Error(friendly);
      }

      // Refresh connections list
      await queryClient.invalidateQueries({ queryKey: ['app-connections'] });
      setOpen(false);
    } catch (err: any) {
      setStatus('error');
      setErrorMessage(err?.message ?? 'Connection failed');
    }
  };

  return (
    <>
      <DialogHeader className="px-5">
        <DialogTitle className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-primary" />
          {t('Connect to {displayName}', { displayName })}
        </DialogTitle>
        <DialogDescription>
          {t(
            'Click below to authorize {displayName}. Your credentials are managed by your organization and never leave our infrastructure.',
            { displayName },
          )}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col items-center justify-center py-8 px-5">
        <div className="flex items-center gap-2 mb-4 text-sm text-muted-foreground">
          <Shield className="w-4 h-4" />
          <span>{t('Secured by ThinkFleet Shield')}</span>
        </div>

        {/* Per-provider required-config form. Renders for providers
            whose authorization URL templates a `${connectionConfig.X}`
            variable (Shopify subdomain, Jira subdomain, Zendesk, etc.).
            Empty for providers that need no extra input. */}
        {requiredConfig.length > 0 && (
          <div className="w-full max-w-md mb-5 space-y-3">
            {requiredConfig.map((field) => (
              <div key={field.name} className="space-y-1.5">
                <Label htmlFor={`oauth-config-${field.name}`} className="text-xs">
                  {field.label}
                </Label>
                <div className="flex items-stretch">
                  {field.prefix && (
                    <span className="text-xs text-muted-foreground px-2 py-2 bg-muted/40 border border-r-0 rounded-l-md select-none">
                      {field.prefix}
                    </span>
                  )}
                  <Input
                    id={`oauth-config-${field.name}`}
                    type="text"
                    placeholder={field.example ?? ''}
                    value={configValues[field.name] ?? ''}
                    onChange={(e) =>
                      setConfigValues((v) => ({ ...v, [field.name]: e.target.value }))
                    }
                    className={`${field.prefix ? 'rounded-l-none' : ''} ${field.suffix ? 'rounded-r-none' : ''}`}
                    disabled={status === 'connecting'}
                  />
                  {field.suffix && (
                    <span className="text-xs text-muted-foreground px-2 py-2 bg-muted/40 border border-l-0 rounded-r-md select-none">
                      {field.suffix}
                    </span>
                  )}
                </div>
                {field.description && (
                  <p className="text-[11px] text-muted-foreground">{field.description}</p>
                )}
              </div>
            ))}
          </div>
        )}

        {defaultScopes.length > 0 && (
          <div className="text-xs text-muted-foreground mb-4 text-center max-w-md">
            <p className="font-medium mb-1">{t('Permissions requested:')}</p>
            <p>{defaultScopes.slice(0, 3).join(', ')}{defaultScopes.length > 3 ? `, +${defaultScopes.length - 3} more` : ''}</p>
          </div>
        )}
        <Button
          size="lg"
          onClick={handleConnect}
          disabled={!canConnect}
        >
          {status === 'connecting' ? t('Connecting...') : t('Connect {displayName}', { displayName })}
        </Button>
        {status === 'error' && errorMessage && (
          <div className="mt-4 max-w-md">
            <FormError formMessageId="native-oauth-error">{errorMessage}</FormError>
          </div>
        )}
      </div>

      <DialogFooter className="px-5 pb-4">
        {showTryAnotherMethodButton && (
          <Button
            variant="ghost"
            onClick={onTryAnotherMethodButtonClicked}
            disabled={status === 'connecting'}
          >
            {t('Try another method')}
          </Button>
        )}
        <DialogClose asChild>
          <Button variant="outline" disabled={status === 'connecting'}>
            {t('Cancel')}
          </Button>
        </DialogClose>
      </DialogFooter>
    </>
  );
}

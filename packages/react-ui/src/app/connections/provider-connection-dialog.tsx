import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Shield, Key, User } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormError } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

export type ProviderInfo = {
  providerSlug: string;
  displayName: string;
  authMode: string;
  logoUrl?: string;
};

type ProviderConnectionDialogProps = {
  provider: ProviderInfo;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * Unified connection dialog that handles all auth types based on the provider's authMode:
 * - OAUTH2 / OAUTH2_CC → native OAuth flow (one-click consent)
 * - API_KEY → simple API key input
 * - BASIC → username + password
 * - Custom → falls back to standard connection dialog
 */
export function ProviderConnectionDialog({
  provider,
  open,
  onOpenChange,
}: ProviderConnectionDialogProps) {
  const authMode = provider.authMode?.toUpperCase() ?? 'OAUTH2';

  if (authMode === 'OAUTH2' || authMode === 'OAUTH2_CC') {
    return (
      <OAuthConnectionFlow
        provider={provider}
        open={open}
        onOpenChange={onOpenChange}
      />
    );
  }

  if (authMode === 'API_KEY') {
    return (
      <ApiKeyConnectionFlow
        provider={provider}
        open={open}
        onOpenChange={onOpenChange}
      />
    );
  }

  if (authMode === 'BASIC') {
    return (
      <BasicAuthConnectionFlow
        provider={provider}
        open={open}
        onOpenChange={onOpenChange}
      />
    );
  }

  // Fallback for custom/unknown auth types
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Connect to {name}', { name: provider.displayName })}</DialogTitle>
          <DialogDescription>
            {t('This service requires custom authentication. Please use the Connections tab to set up this connection.')}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('Close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * OAuth flow — one-click consent via native OAuth provider.
 */
function OAuthConnectionFlow({
  provider,
  open,
  onOpenChange,
}: {
  provider: ProviderInfo;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [status, setStatus] = useState<'idle' | 'connecting' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const queryClient = useQueryClient();

  const handleConnect = async () => {
    setStatus('connecting');
    setErrorMessage('');

    try {
      const projectId = authenticationSession.getProjectId();
      if (!projectId) throw new Error('No project selected');

      const callbackUrl = `${window.location.origin}/api/v1/oauth-callback`;

      const { authorizationUrl } = await api.post<{ authorizationUrl: string; sessionId: string }>(
        `/v1/projects/${projectId}/oauth/initiate`,
        {
          providerSlug: provider.providerSlug,
          connectionDisplayName: provider.displayName,
          callbackUrl,
        },
      );

      const winFeatures = 'resizable=no,toolbar=no,left=100,top=100,scrollbars=no,menubar=no,status=no,directories=no,location=no,width=600,height=800';
      const popup = window.open(authorizationUrl, '_blank', winFeatures);
      if (!popup) throw new Error('Popup blocked — allow popups for this site');

      // Wait for popup close or postMessage
      await new Promise<void>((resolve) => {
        let resolved = false;
        const done = () => { if (resolved) return; resolved = true; window.removeEventListener('message', listener); clearInterval(pollClosed); resolve(); };

        const listener = (event: MessageEvent) => {
          if (event.origin !== window.location.origin) return;
          if (event.data?.type === 'oauth_success' || event.data?.type === 'oauth_error') done();
        };
        window.addEventListener('message', listener);

        const pollClosed = setInterval(() => { if (popup.closed) done(); }, 500);

        setTimeout(() => done(), 300000);
      });

      await queryClient.invalidateQueries({ queryKey: ['app-connections'] });
      onOpenChange(false);
    } catch (err: any) {
      setStatus('error');
      setErrorMessage(err?.message ?? 'Connection failed');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="size-5 text-primary" />
            {t('Connect to {name}', { name: provider.displayName })}
          </DialogTitle>
          <DialogDescription>
            {t('Click below to authorize access. Your credentials are managed securely.')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center py-6">
          <Button
            size="lg"
            onClick={handleConnect}
            disabled={status === 'connecting'}
          >
            {status === 'connecting' ? t('Connecting...') : t('Connect {name}', { name: provider.displayName })}
          </Button>
          {status === 'error' && errorMessage && (
            <div className="mt-4 w-full">
              <FormError formMessageId="provider-oauth-error">{errorMessage}</FormError>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * API Key flow — simple key input.
 */
function ApiKeyConnectionFlow({
  provider,
  open,
  onOpenChange,
}: {
  provider: ProviderInfo;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [apiKey, setApiKey] = useState('');
  const [displayName, setDisplayName] = useState(provider.displayName);
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const queryClient = useQueryClient();

  const handleSave = async () => {
    if (!apiKey.trim()) {
      setErrorMessage('API key is required');
      return;
    }
    setStatus('saving');
    setErrorMessage('');

    try {
      const projectId = authenticationSession.getProjectId();
      if (!projectId) throw new Error('No project selected');

      // Use standard connection upsert (not /oauth/connect which is gated by managedOAuthEnabled)
      await api.post('/v1/app-connections', {
        externalId: `${provider.providerSlug}-api-key`,
        displayName,
        pieceName: `@activepieces/piece-${provider.providerSlug}`,
        type: 'SECRET_TEXT',
        value: {
          type: 'SECRET_TEXT',
          secret_text: apiKey,
        },
      });

      await queryClient.invalidateQueries({ queryKey: ['app-connections'] });
      onOpenChange(false);
    } catch (err: any) {
      setStatus('error');
      setErrorMessage(err?.message ?? 'Failed to save connection');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Key className="size-5 text-primary" />
            {t('Connect to {name}', { name: provider.displayName })}
          </DialogTitle>
          <DialogDescription>
            {t('Enter your API key to connect this service.')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          <div>
            <Label>{t('Display Name')}</Label>
            <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div>
            <Label>{t('API Key')}</Label>
            <Input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={t('Enter your API key')}
            />
          </div>
          {status === 'error' && errorMessage && (
            <FormError formMessageId="provider-api-key-error">{errorMessage}</FormError>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={handleSave} disabled={status === 'saving'}>
            {status === 'saving' ? t('Saving...') : t('Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Basic Auth flow — username + password.
 */
function BasicAuthConnectionFlow({
  provider,
  open,
  onOpenChange,
}: {
  provider: ProviderInfo;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState(provider.displayName);
  const [status, setStatus] = useState<'idle' | 'saving' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const queryClient = useQueryClient();

  const handleSave = async () => {
    if (!username.trim() || !password.trim()) {
      setErrorMessage('Username and password are required');
      return;
    }
    setStatus('saving');
    setErrorMessage('');

    try {
      const projectId = authenticationSession.getProjectId();
      if (!projectId) throw new Error('No project selected');

      await api.post('/v1/app-connections', {
        externalId: `${provider.providerSlug}-basic`,
        displayName,
        pieceName: `@activepieces/piece-${provider.providerSlug}`,
        type: 'BASIC_AUTH',
        value: {
          type: 'BASIC_AUTH',
          username,
          password,
        },
      });

      await queryClient.invalidateQueries({ queryKey: ['app-connections'] });
      onOpenChange(false);
    } catch (err: any) {
      setStatus('error');
      setErrorMessage(err?.message ?? 'Failed to save connection');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <User className="size-5 text-primary" />
            {t('Connect to {name}', { name: provider.displayName })}
          </DialogTitle>
          <DialogDescription>
            {t('Enter your credentials to connect this service.')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          <div>
            <Label>{t('Display Name')}</Label>
            <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </div>
          <div>
            <Label>{t('Username')}</Label>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div>
            <Label>{t('Password')}</Label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {status === 'error' && errorMessage && (
            <FormError formMessageId="provider-basic-auth-error">{errorMessage}</FormError>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={handleSave} disabled={status === 'saving'}>
            {status === 'saving' ? t('Saving...') : t('Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

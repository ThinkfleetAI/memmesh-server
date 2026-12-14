import {
  OAuthClient,
  OAuthClientOrigin,
  OAuthClientWithSecret,
} from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plus, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { AdminMemoryShell } from '../shell';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { oauthClientApi } from '@/features/oauth-clients/lib/oauth-client-api';

/**
 * OAuth client registry — what lets Claude, ChatGPT and Grok sign a user in.
 *
 * Most rows here appear on their own: those clients register dynamically the
 * first time someone connects, and need no credential at all. Creating one by
 * hand is for a client that can't self-register and wants an id and secret
 * pasted into a settings panel.
 *
 * The secret exists exactly once, in the create/rotate response. We show it in
 * a one-time banner and never fetch it again — losing it means rotating.
 */
export default function OAuthClientsPage() {
  const queryClient = useQueryClient();
  const queryKey = ['oauth-clients'];

  const [displayName, setDisplayName] = useState('');
  const [redirectUris, setRedirectUris] = useState('');
  const [justIssued, setJustIssued] = useState<OAuthClientWithSecret | null>(
    null,
  );

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => oauthClientApi.list(),
  });

  const parsedUris = redirectUris
    .split(/[\s,]+/)
    .map((u) => u.trim())
    .filter(Boolean);

  const create = useMutation({
    mutationFn: () =>
      oauthClientApi.create({ displayName, redirectUris: parsedUris }),
    onSuccess: (client) => {
      setJustIssued(client);
      setDisplayName('');
      setRedirectUris('');
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: () =>
      toast.error('Could not create client', {
        description:
          'Redirect URIs must be https (or http on localhost) with no fragment.',
      }),
  });

  const rotate = useMutation({
    mutationFn: (id: string) => oauthClientApi.rotateSecret(id),
    onSuccess: (client) => {
      setJustIssued(client);
      toast.success('Secret rotated — the previous one no longer works');
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: () => toast.error('Could not rotate secret'),
  });

  const revoke = useMutation({
    mutationFn: (client: OAuthClient) =>
      oauthClientApi.update(client.id, { revoked: !client.revoked }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey }),
    onError: () => toast.error('Could not update client'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => oauthClientApi.delete(id),
    onSuccess: () => {
      toast.success('Client deleted and its tokens revoked');
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: () => toast.error('Could not delete client'),
  });

  const clients = data?.data ?? [];

  return (
    <AdminMemoryShell>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <header>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <ShieldCheck className="size-5" />
            OAuth Clients
          </h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            Applications allowed to sign users in to MemMesh. Claude, ChatGPT
            and Grok register themselves the first time someone connects and
            appear here automatically — you only need to create one by hand for
            a client that asks you to paste a client ID and secret.
          </p>
        </header>

        {justIssued && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950">
            <p className="text-sm font-medium">
              Copy the secret now — it will not be shown again.
            </p>
            <div className="mt-3 flex flex-col gap-2">
              <CopyRow label="Client ID" value={justIssued.clientId} />
              <CopyRow label="Client Secret" value={justIssued.clientSecret} />
            </div>
            <Button
              className="mt-3"
              size="sm"
              variant="ghost"
              onClick={() => setJustIssued(null)}
            >
              Done
            </Button>
          </div>
        )}

        <form
          className="flex flex-col gap-2 rounded-lg border bg-card p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (displayName.trim() && parsedUris.length > 0) create.mutate();
          }}
        >
          <Input
            placeholder="Client name (e.g. Acme internal agent)"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <Input
            placeholder="Redirect URIs, one per line or comma separated"
            value={redirectUris}
            onChange={(e) => setRedirectUris(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Must match the client&apos;s callback exactly — no wildcards, no
            trailing paths.
          </p>
          <Button
            className="self-start"
            type="submit"
            loading={create.isPending}
            disabled={!displayName.trim() || parsedUris.length === 0}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Create client
          </Button>
        </form>

        {isLoading && (
          <p className="text-sm text-muted-foreground">Loading clients…</p>
        )}

        {!isLoading && clients.length === 0 && (
          <div className="rounded-lg border border-dashed p-10 text-center">
            <p className="text-sm text-muted-foreground">
              No OAuth clients yet. Connect MemMesh from Claude or ChatGPT and
              one will appear here.
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {clients.map((client) => (
            <div
              key={client.id}
              className="flex items-start justify-between gap-4 rounded-lg border bg-card p-4"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">
                    {client.displayName}
                  </span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {client.origin === OAuthClientOrigin.DYNAMIC
                      ? 'Self-registered'
                      : 'Managed'}
                  </span>
                  {client.revoked && (
                    <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[11px] font-medium text-destructive">
                      Revoked
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                  {client.clientId}
                </p>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {client.redirectUris.join(', ')}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {client.lastUsedAt
                    ? `Last used ${new Date(
                        client.lastUsedAt,
                      ).toLocaleDateString()}`
                    : 'Never used'}
                  {client.secretRotatedAt &&
                    ` · secret rotated ${new Date(
                      client.secretRotatedAt,
                    ).toLocaleDateString()}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {client.origin === OAuthClientOrigin.MANAGED && (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={rotate.isPending}
                    onClick={() => rotate.mutate(client.id)}
                  >
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                    Rotate
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  loading={revoke.isPending}
                  onClick={() => revoke.mutate(client)}
                >
                  {client.revoked ? 'Restore' : 'Revoke'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={remove.isPending}
                  onClick={() => remove.mutate(client.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AdminMemoryShell>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-xs text-muted-foreground">
        {label}
      </span>
      <code className="min-w-0 flex-1 truncate rounded bg-background px-2 py-1.5 font-mono text-xs">
        {value}
      </code>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          void navigator.clipboard.writeText(value);
          toast.success(`${label} copied`);
        }}
      >
        <Copy className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

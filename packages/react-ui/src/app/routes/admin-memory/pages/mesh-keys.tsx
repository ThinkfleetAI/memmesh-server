import { ErrorCode, MeshKeyWithValue } from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeySquare, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { AdminMemoryShell } from '../shell';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { meshKeyApi } from '@/features/brains/lib/brain-catalog-api';
import { projectCollectionUtils } from '@/hooks/project-collection';
import { api } from '@/lib/api';

/**
 * MeshKey management — the buyer's credential for consuming brains (§13.4).
 *
 * The plaintext value exists exactly once, in the create response. We surface it
 * in a one-time banner and never fetch it again; if the user loses it they mint
 * a new key and revoke the old one.
 */
export default function MeshKeysPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;
  const queryClient = useQueryClient();
  const queryKey = ['mesh-keys', projectId];

  const [displayName, setDisplayName] = useState('');
  const [justCreated, setJustCreated] = useState<MeshKeyWithValue | null>(null);

  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: () => meshKeyApi.list(projectId),
  });

  const create = useMutation({
    mutationFn: () => meshKeyApi.create(projectId, { displayName }),
    onSuccess: (key) => {
      setJustCreated(key);
      setDisplayName('');
      void queryClient.invalidateQueries({ queryKey });
    },
    // Issuing a key is gated on memory.mesh_router — say so rather than
    // failing silently.
    onError: (error) => {
      if (api.isApError(error, ErrorCode.FEATURE_DISABLED)) {
        toast.error('Hosted Mesh Router is not on your plan', {
          description:
            'Mesh Keys let your agents consume brains over the hosted Router. Upgrade to enable it.',
        });
        return;
      }
      toast.error('Could not create key');
    },
  });

  const revoke = useMutation({
    mutationFn: (meshKeyId: string) => meshKeyApi.revoke(projectId, meshKeyId),
    onSuccess: () => {
      toast.success('Key revoked');
      void queryClient.invalidateQueries({ queryKey });
    },
  });

  const keys = data?.data ?? [];

  return (
    <AdminMemoryShell>
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <header>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <KeySquare className="size-5" />
            Mesh Keys
          </h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">
            A MeshKey authenticates your agents against brains in the catalog.
            Send it as <span className="font-mono">Authorization: Bearer</span>{' '}
            when calling a brain&apos;s MCP endpoint.
          </p>
        </header>

        {justCreated && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950">
            <p className="text-sm font-medium">
              Copy your key now — it will not be shown again.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-background px-2 py-1.5 font-mono text-xs">
                {justCreated.value}
              </code>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void navigator.clipboard.writeText(justCreated.value);
                  toast.success('Key copied');
                }}
              >
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setJustCreated(null)}
              >
                Done
              </Button>
            </div>
          </div>
        )}

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (displayName.trim()) create.mutate();
          }}
        >
          <Input
            placeholder="Key name (e.g. production agent)"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
          <Button
            type="submit"
            loading={create.isPending}
            disabled={!displayName.trim()}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Create key
          </Button>
        </form>

        {isLoading && (
          <p className="text-sm text-muted-foreground">Loading keys…</p>
        )}

        {!isLoading && keys.length === 0 && (
          <div className="rounded-lg border border-dashed p-10 text-center">
            <p className="text-sm text-muted-foreground">
              No Mesh Keys yet. Create one to start consuming brains.
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {keys.map((key) => (
            <div
              key={key.id}
              className="flex items-center justify-between rounded-lg border bg-card p-4"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{key.displayName}</span>
                  {key.revoked && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      Revoked
                    </span>
                  )}
                </div>
                <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                  {key.prefix}…{' '}
                  {key.lastUsedAt
                    ? `· last used ${new Date(
                        key.lastUsedAt,
                      ).toLocaleDateString()}`
                    : '· never used'}
                </p>
              </div>
              {!key.revoked && (
                <Button
                  size="sm"
                  variant="ghost"
                  loading={revoke.isPending}
                  onClick={() => revoke.mutate(key.id)}
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Revoke
                </Button>
              )}
            </div>
          ))}
        </div>
      </div>
    </AdminMemoryShell>
  );
}

import { ApiKeyResponseWithoutValue } from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiKeyApi } from '@/features/platform-admin/lib/api-key-api';

import { PERMISSION_GROUPS } from './new-api-key-dialog';

type EditApiKeyDialogProps = {
  apiKey: ApiKeyResponseWithoutValue | null;
  onOpenChange: (open: boolean) => void;
  onUpdated: () => void;
};

/**
 * Edit an existing key's permissions in place.
 *
 * Previously the only way to change a key's permissions was delete + re-create,
 * which mints a NEW secret and breaks every integration using the old one — so
 * in practice permissions were frozen at creation time. This edits the existing
 * key; the value is never regenerated.
 */
export const EditApiKeyDialog = ({
  apiKey,
  onOpenChange,
  onUpdated,
}: EditApiKeyDialogProps) => {
  const [selected, setSelected] = useState<string[]>([]);

  // Reset the draft whenever a different key is opened, so the checkboxes
  // always reflect THAT key rather than the previously edited one.
  useEffect(() => {
    setSelected(apiKey?.permissions ?? []);
  }, [apiKey]);

  const toggle = (perm: string) =>
    setSelected((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm],
    );

  const { mutate, isPending } = useMutation({
    mutationFn: () => {
      if (!apiKey) throw new Error('no key selected');
      return apiKeyApi.update(apiKey.id, { permissions: selected });
    },
    onSuccess: () => {
      toast.success(t('Permissions updated'), {
        description: t('The key value is unchanged — no need to re-issue it.'),
      });
      onUpdated();
      onOpenChange(false);
    },
    onError: (err) =>
      toast.error(t('Failed to update permissions'), {
        description: String(err instanceof Error ? err.message : err),
      }),
  });

  const onSave = () => {
    // An empty permissions array means FULL ACCESS server-side, so saving an
    // empty selection would silently WIDEN the key instead of narrowing it.
    // Refuse rather than escalate privilege by accident.
    if (selected.length === 0) {
      toast.error(t('Select at least one permission'));
      return;
    }
    mutate();
  };

  return (
    <Dialog open={apiKey !== null} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Edit permissions')}</DialogTitle>
          <DialogDescription>
            {t(
              'Change what "{name}" can do. The key value is unchanged, so integrations using it keep working.',
              { name: apiKey?.displayName ?? '' },
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[280px] overflow-y-auto space-y-3 rounded-md border p-3">
          {PERMISSION_GROUPS.map((group) => (
            <div key={group.heading} className="space-y-1.5">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {t(group.heading)}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {group.perms.map((perm) => (
                  <div key={perm.value} className="flex items-center space-x-2">
                    <Checkbox
                      id={`edit-perm-${perm.value}`}
                      checked={selected.includes(perm.value)}
                      onCheckedChange={() => toggle(perm.value)}
                    />
                    <label
                      htmlFor={`edit-perm-${perm.value}`}
                      className="text-xs leading-tight cursor-pointer"
                    >
                      {t(perm.label)}
                    </label>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={onSave} disabled={isPending}>
            {isPending ? t('Saving…') : t('Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

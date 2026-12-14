import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import React, { useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { licenseAdminApi } from '../lib/license-admin-api';

/**
 * Pull plan tier + cap + features from billing.thinkfleet.ai (Lago)
 * and upsert into the platform's license state. This is the only
 * supported way to set plan/cap/features going forward — manual
 * editing is gone, billing is the single source of truth.
 */
export function SyncFromBillingDialog({
  open,
  onOpenChange,
  platformId,
  onSynced,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  platformId: string;
  onSynced: () => void;
}) {
  const [lagoCustomerId, setLagoCustomerId] = useState('');

  const sync = useMutation({
    mutationFn: () =>
      licenseAdminApi.syncFromBilling(platformId, lagoCustomerId.trim()),
    onSuccess: (data) => {
      if (data.source === 'fallback') {
        toast.error(
          t(
            'Billing unreachable. Platform set to Free tier as a fallback — verify LAGO_API_KEY is configured.',
          ) as string,
        );
      } else {
        toast.success(
          t('Synced from billing: {tier}, cap {cap}', {
            tier: data.planTier,
            cap: data.memoryCap.toLocaleString(),
          }) as string,
        );
      }
      onSynced();
      onOpenChange(false);
    },
    onError: () => toast.error(t('Sync failed') as string),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="size-4" />
            {t('Sync from billing.thinkfleet.ai')}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="text-xs text-muted-foreground bg-muted rounded p-3 flex items-start gap-2">
            <AlertTriangle className="size-3.5 mt-0.5 flex-shrink-0" />
            <div>
              {t(
                'Plan tier, memory cap, and features are sourced exclusively from billing. This call pulls the customer\'s active subscription + entitlements and overwrites the local state.',
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">{t('Platform ID')}</Label>
            <Input value={platformId} disabled className="font-mono" />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label className="text-xs">{t('Lago customer external ID')}</Label>
            <Input
              value={lagoCustomerId}
              onChange={(e) => setLagoCustomerId(e.target.value)}
              placeholder="cust_acme_corp"
              className="font-mono"
            />
            <div className="text-xs text-muted-foreground">
              {t(
                'The external_id used when this customer was created in Lago. Often the same as the platform ID or your CRM customer key.',
              )}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={sync.isPending}
          >
            {t('Cancel')}
          </Button>
          <Button
            onClick={() => sync.mutate()}
            disabled={lagoCustomerId.trim().length < 1 || sync.isPending}
          >
            <RefreshCw className="size-3.5" />
            {sync.isPending ? t('Syncing…') : t('Sync now')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PlanBadge({ planTier }: { planTier: string }) {
  return <Badge variant="outline">{planTier}</Badge>;
}

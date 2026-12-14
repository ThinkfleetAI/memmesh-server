import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { Copy, KeyRound } from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  licenseAdminApi,
  type IssueLicenseKeyResponse,
  type LicenseEnvironment,
  type LicenseTier,
} from '../lib/license-admin-api';

/**
 * Issue License Key — operator workflow to mint a new key for a
 * customer. The raw key is returned EXACTLY ONCE; the dialog
 * surfaces it with a copy button + a clear warning that it can't
 * be retrieved later.
 */
export function IssueKeyDialog({
  open,
  onOpenChange,
  onIssued,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onIssued: () => void;
}) {
  const [customerId, setCustomerId] = useState('');
  const [planTier, setPlanTier] = useState<LicenseTier>('pro');
  const [environment, setEnvironment] =
    useState<LicenseEnvironment>('desktop');
  const [memoryCap, setMemoryCap] = useState('10000');
  const [features, setFeatures] = useState('');
  const [label, setLabel] = useState('');
  const [issued, setIssued] = useState<IssueLicenseKeyResponse | null>(null);

  const issue = useMutation({
    mutationFn: () =>
      licenseAdminApi.issueKey({
        customerId: customerId.trim(),
        planTier,
        environment,
        memoryCap: parseInt(memoryCap, 10),
        features: features
          .split(',')
          .map((f) => f.trim())
          .filter(Boolean),
        ...(label.trim() ? { label: label.trim() } : {}),
      }),
    onSuccess: (data) => {
      setIssued(data);
      onIssued();
    },
    onError: () => toast.error(t('Failed to issue license') as string),
  });

  const reset = () => {
    setCustomerId('');
    setPlanTier('pro');
    setEnvironment('desktop');
    setMemoryCap('10000');
    setFeatures('');
    setLabel('');
    setIssued(null);
  };

  const handleClose = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const copyKey = async () => {
    if (!issued) return;
    await navigator.clipboard.writeText(issued.rawKey);
    toast.success(t('License key copied') as string);
  };

  const canSubmit = customerId.trim().length > 0 && parseInt(memoryCap, 10) > 0;

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4" />
            {issued ? t('License key issued') : t('Issue new license key')}
          </DialogTitle>
        </DialogHeader>

        {issued ? (
          <div className="flex flex-col gap-4">
            <div className="rounded-md border-2 border-amber-500/60 bg-amber-50/40 dark:bg-amber-950/20 p-4">
              <div className="text-xs text-amber-600 dark:text-amber-400 font-medium mb-2">
                {t('SAVE THIS KEY NOW — it cannot be retrieved later')}
              </div>
              <div className="font-mono text-sm break-all bg-background border rounded p-2 mb-3">
                {issued.rawKey}
              </div>
              <Button variant="outline" size="sm" onClick={copyKey}>
                <Copy className="size-3.5" />
                {t('Copy to clipboard')}
              </Button>
            </div>
            <div className="text-sm flex flex-col gap-2">
              <Row label={t('Customer')} value={issued.customerId} />
              <Row label={t('Plan')}>
                <Badge variant="outline">{issued.planTier}</Badge>
              </Row>
              <Row label={t('Environment')} value={issued.environment} />
              <Row
                label={t('Memory cap')}
                value={issued.memoryCap.toLocaleString()}
              />
              {issued.features.length > 0 && (
                <Row label={t('Features')}>
                  <div className="flex flex-wrap gap-1">
                    {issued.features.map((f) => (
                      <Badge key={f} variant="outline" className="text-xs">
                        {f}
                      </Badge>
                    ))}
                  </div>
                </Row>
              )}
            </div>
            <DialogFooter>
              <Button onClick={() => handleClose(false)}>{t('Done')}</Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">{t('Customer ID')}</Label>
              <Input
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                placeholder="cust_abc or lago_xyz"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs">{t('Plan tier')}</Label>
                <Select
                  value={planTier}
                  onValueChange={(v) => setPlanTier(v as LicenseTier)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="free">Free</SelectItem>
                    <SelectItem value="pro">Pro</SelectItem>
                    <SelectItem value="team">Team</SelectItem>
                    <SelectItem value="enterprise">Enterprise</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label className="text-xs">{t('Environment')}</Label>
                <Select
                  value={environment}
                  onValueChange={(v) =>
                    setEnvironment(v as LicenseEnvironment)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="desktop">Desktop</SelectItem>
                    <SelectItem value="self_host_saas">
                      Self-host SaaS
                    </SelectItem>
                    <SelectItem value="thinkfleet_saas">
                      ThinkFleet SaaS
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">{t('Memory cap')}</Label>
              <Input
                type="number"
                min={1}
                value={memoryCap}
                onChange={(e) => setMemoryCap(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">
                {t('Features (comma-separated, optional)')}
              </Label>
              <Input
                value={features}
                onChange={(e) => setFeatures(e.target.value)}
                placeholder="cohort, packs"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-xs">{t('Label (optional)')}</Label>
              <Input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="acme-prod, ryan-laptop"
              />
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => handleClose(false)}
                disabled={issue.isPending}
              >
                {t('Cancel')}
              </Button>
              <Button
                onClick={() => issue.mutate()}
                disabled={!canSubmit || issue.isPending}
              >
                <KeyRound className="size-3.5" />
                {issue.isPending ? t('Issuing…') : t('Issue key')}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Row({
  label,
  value,
  children,
}: {
  label: string;
  value?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex justify-between items-center gap-3">
      <span className="text-muted-foreground text-xs">{label}</span>
      {children ?? <span className="font-mono text-xs">{value}</span>}
    </div>
  );
}

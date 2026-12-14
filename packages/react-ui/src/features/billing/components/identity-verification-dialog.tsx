import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { platformBillingApi } from '../lib/api';

import { CostConfirmDialog } from './cost-confirm-dialog';

/**
 * Identity verification gate for outbound calling.
 *
 * UX modeled on the RetellAI / Persona screenshot the user shared
 * earlier in the conversation: clean "Verify your identity" modal with
 * a single Start verification CTA. We use Stripe Identity instead of
 * Persona — same operator experience, native Stripe customer linkage,
 * cheaper per check (~$1.50).
 *
 * Flow:
 * 1. Operator clicks Start verification → optional cost-confirmation
 *    modal (one-time identity_verification fee from chargeable_action)
 *    → confirm.
 * 2. Backend creates Stripe verification session, returns hosted URL.
 * 3. URL opens in a popup. Operator submits ID + selfie on Stripe's
 *    hosted page. Stripe webhook fires identity.verification_session.verified.
 * 4. Webhook flips identityVerifiedAt. We poll status every 3s while
 *    popup is open; once it closes we re-fetch status.
 * 5. Verified state shows a green check + "Identity verified" badge.
 */
export function IdentityVerificationDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [costConfirmOpen, setCostConfirmOpen] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const { data: status, isLoading } = useQuery({
    queryKey: ['identity-status'],
    queryFn: () => platformBillingApi.getIdentityStatus(),
    refetchInterval: open ? 5_000 : false,
  });

  const startMutation = useMutation({
    mutationFn: () => platformBillingApi.startIdentityVerification(),
    onSuccess: ({ url }) => {
      const winFeatures = [
        'resizable=yes',
        'scrollbars=yes',
        'width=600',
        'height=800',
        'left=100',
        'top=50',
      ].join(',');
      const popup = window.open(url, '_blank', winFeatures);
      if (!popup) {
        toast.error(t('Popup blocked. Please allow popups and try again.'));
        return;
      }
      popupRef.current = popup;
      setCostConfirmOpen(false);

      // Poll status while popup is open. When popup closes, do a final
      // refetch so verified state shows up immediately.
      pollRef.current = window.setInterval(() => {
        if (popupRef.current?.closed) {
          window.clearInterval(pollRef.current!);
          pollRef.current = null;
          queryClient.invalidateQueries({ queryKey: ['identity-status'] });
        }
      }, 1000);
    },
    onError: () => {
      toast.error(t('Could not start verification. Try again in a moment.'));
    },
  });

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const verified = !!status?.verified;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-5 text-primary" />
              <DialogTitle>{t('Verify your identity')}</DialogTitle>
              {verified ? (
                <Badge className="gap-1 bg-emerald-500/15 text-emerald-700 border-emerald-500/30">
                  <CheckCircle2 className="size-3" />
                  {t('Verified')}
                </Badge>
              ) : null}
            </div>
            <DialogDescription className="pt-2">
              {t(
                'To ensure the security and integrity of our platform, we require identity verification before enabling outbound calls. The process is quick, secure, and only needs to be completed once.',
              )}
            </DialogDescription>
          </DialogHeader>

          {verified ? (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-3 flex items-start gap-2">
              <CheckCircle2 className="size-4 text-emerald-600 mt-0.5 shrink-0" />
              <div className="text-sm">
                <div className="font-medium text-emerald-700">
                  {t('Identity verified')}
                </div>
                <div className="text-xs text-muted-foreground mt-0.5">
                  {status?.verifiedAt
                    ? t('Verified on {date}', {
                          date: new Date(status.verifiedAt).toLocaleDateString(),
                        })
                    : null}
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  {t(
                    'Outbound calling is enabled for this platform. You can place calls from the Voice Calls page.',
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-lg border bg-muted/20 px-3 py-2">
                <p className="text-xs text-muted-foreground">
                  {t(
                    'You will be redirected to a secure verification page hosted by Stripe Identity. You will need a government-issued photo ID and a working camera (for the selfie step).',
                  )}
                </p>
              </div>
              <div className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  {t('Powered by Stripe Identity')}
                </span>
                {' · '}
                {t('SOC 2 + GDPR compliant')}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              {verified ? t('Close') : t('Cancel')}
            </Button>
            {!verified ? (
              <Button
                onClick={() => setCostConfirmOpen(true)}
                disabled={startMutation.isPending || isLoading}
              >
                {startMutation.isPending ? (
                  <Loader2 className="size-4 mr-2 animate-spin" />
                ) : null}
                {t('Start verification')}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CostConfirmDialog
        open={costConfirmOpen}
        onOpenChange={setCostConfirmOpen}
        title={t('Start identity verification?')}
        description={t(
          'Stripe Identity will charge a one-time verification fee per attempt. Failed verifications can be retried at no additional cost.',
        )}
        items={[{ slug: 'identity_verification' }]}
        footnote={t(
          'You will be charged when Stripe completes the verification. You can cancel the popup before submitting your ID at no cost.',
        )}
        onConfirm={() => startMutation.mutate()}
        isConfirming={startMutation.isPending}
        confirmLabel={t('Continue to Stripe')}
      />
    </>
  );
}

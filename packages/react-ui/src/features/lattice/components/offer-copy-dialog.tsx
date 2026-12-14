import { CommunicationChannel, OfferCopyVariant } from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { Check, Copy, Send, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LoadingSpinner } from '@/components/ui/spinner';
import { toast } from 'sonner';
import { latticeApi } from '@/features/lattice/lib/lattice-api';
import { authenticationSession } from '@/lib/authentication-session';

/**
 * Lattice — winback dialog.
 *
 * Two-stage flow in one dialog:
 *   1. Generate three LLM copy variants (concise / friendly / urgent)
 *      for the pattern_break event. Auto-fires on open.
 *   2. Operator picks a channel + variant + clicks Send. The send
 *      routes through latticeApi.sendWinback → server-side fires the
 *      project's pattern_break engagement rule with the chosen body
 *      and channel as overrides. No parallel send pipeline.
 *
 * After a send: the dialog locks (one winback per pattern_break event)
 * and shows a Sent state. The parent `onSent` fires so the break queue
 * can refetch and reflect the row's new state.
 *
 * Rate-limited server-side (offer-copy 10/min/IP, send 6/min/IP). The
 * Send button additionally disables itself while the mutation runs to
 * prevent double-clicks.
 */

const CHANNEL_OPTIONS: ReadonlyArray<{ value: CommunicationChannel; label: string }> = [
  { value: CommunicationChannel.EMAIL, label: 'Email' },
  { value: CommunicationChannel.SMS, label: 'SMS' },
  { value: CommunicationChannel.RCS, label: 'RCS' },
  { value: CommunicationChannel.WHATSAPP, label: 'WhatsApp' },
  { value: CommunicationChannel.PUSH, label: 'Push' },
];

export function OfferCopyDialog({
  open,
  onOpenChange,
  eventId,
  patternSummary,
  defaultChannel = CommunicationChannel.EMAIL,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  patternSummary: string;
  /** Defaults the channel picker. PR 26+ will source this from the
   *  contact's channel_preference Lattice pattern when present. */
  defaultChannel?: CommunicationChannel;
  /** Fires after a successful send so the parent can invalidate its
   *  break-queue query and reflect the row as sent. */
  onSent?: () => void;
}) {
  const projectId = authenticationSession.getProjectId() ?? '';
  const [channel, setChannel] = useState<CommunicationChannel>(defaultChannel);
  const [sentVariant, setSentVariant] = useState<string | null>(null);

  const generate = useMutation({
    mutationFn: () => latticeApi.generateOfferCopy(projectId, eventId),
  });

  const send = useMutation({
    mutationFn: (variant: OfferCopyVariant) =>
      latticeApi.sendWinback(projectId, eventId, {
        variant: variant.tone,
        copyText: variant.body,
        channel,
      }),
    onSuccess: (res, variant) => {
      setSentVariant(variant.tone);
      const description = res.alreadySent
        ? t('A winback for this pattern_break was already sent.')
        : t('Routed through your engagement rule via {channel}.', { channel });
      if (res.alreadySent) {
        toast.info(t('Already sent'), { description });
      }
      else {
        toast.success(t('Winback sent'), { description });
      }
      onSent?.();
      // Auto-close after a short beat so the operator sees the toast
      // confirm the action — closing instantly feels like "did it work?".
      setTimeout(() => onOpenChange(false), 1200);
    },
    onError: (err) => {
      toast.error(t('Send failed'), {
        description: err instanceof Error ? err.message : t('Unknown error'),
      });
    },
  });

  // Auto-trigger copy generation on open. The operator already clicked
  // "Generate copy" to get here — making them click again is friction.
  useEffect(() => {
    if (open && !generate.isPending && !generate.data && !generate.isError) {
      generate.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Reset send state when the dialog reopens for a different event.
  useEffect(() => {
    if (open) setSentVariant(null);
  }, [open, eventId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4" />
            {t('Suggested winback copy')}
          </DialogTitle>
          <DialogDescription className="text-xs italic">
            {patternSummary}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2 pb-1">
          <Label htmlFor="winback-channel" className="text-xs text-muted-foreground">
            {t('Channel')}
          </Label>
          <Select
            value={channel}
            onValueChange={(v) => setChannel(v as CommunicationChannel)}
            disabled={send.isPending || sentVariant !== null}
          >
            <SelectTrigger id="winback-channel" className="h-8 w-40 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CHANNEL_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value} className="text-xs">
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          {generate.isPending ? (
            <div className="py-8 flex flex-col items-center gap-2">
              <LoadingSpinner />
              <div className="text-xs text-muted-foreground">
                {t('Asking the LLM for three variants…')}
              </div>
            </div>
          ) : generate.isError ? (
            <div className="py-8 text-center text-sm text-destructive">
              {generate.error instanceof Error
                ? generate.error.message
                : t('Copy generation failed')}
              <div className="mt-3">
                <Button variant="outline" size="sm" onClick={() => generate.mutate()}>
                  {t('Try again')}
                </Button>
              </div>
            </div>
          ) : generate.data ? (
            <div className="flex flex-col gap-2">
              {generate.data.variants.map((v) => (
                <VariantCard
                  key={v.tone}
                  variant={v}
                  channel={channel}
                  onSend={() => send.mutate(v)}
                  sending={send.isPending && send.variables?.tone === v.tone}
                  sent={sentVariant === v.tone}
                  disabled={sentVariant !== null && sentVariant !== v.tone}
                />
              ))}
              <div className="text-[10px] text-muted-foreground pt-1 px-1">
                {sentVariant
                  ? t('Sent. One winback per pattern_break — close to return to the queue.')
                  : t('Sent via your engagement rule (delivery flow + opt-out applied). One winback per pattern_break.')}
              </div>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function VariantCard({
  variant,
  channel,
  onSend,
  sending,
  sent,
  disabled,
}: {
  variant: OfferCopyVariant;
  channel: CommunicationChannel;
  onSend: () => void;
  sending: boolean;
  sent: boolean;
  disabled: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    void navigator.clipboard.writeText(variant.body).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className="border rounded-md p-3 flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <Badge variant="outline" className="font-mono text-xs">
          {variant.tone}
        </Badge>
        <div className="flex items-center gap-1.5">
          <Button
            variant={copied ? 'default' : 'outline'}
            size="sm"
            className="h-7 px-2"
            onClick={handleCopy}
            disabled={sending}
          >
            {copied ? (
              <>
                <Check className="size-3" />
                <span className="ml-1.5 text-xs">{t('Copied')}</span>
              </>
            ) : (
              <>
                <Copy className="size-3" />
                <span className="ml-1.5 text-xs">{t('Copy')}</span>
              </>
            )}
          </Button>
          <Button
            variant={sent ? 'default' : 'default'}
            size="sm"
            className="h-7 px-2"
            onClick={onSend}
            disabled={sending || sent || disabled}
            title={t('Send via {channel}', { channel })}
          >
            {sent ? (
              <>
                <Check className="size-3" />
                <span className="ml-1.5 text-xs">{t('Sent')}</span>
              </>
            ) : sending ? (
              <>
                <LoadingSpinner className="size-3" />
                <span className="ml-1.5 text-xs">{t('Sending')}</span>
              </>
            ) : (
              <>
                <Send className="size-3" />
                <span className="ml-1.5 text-xs">{t('Send')}</span>
              </>
            )}
          </Button>
        </div>
      </div>
      <div className="text-sm whitespace-pre-wrap">{variant.body}</div>
      <div className="text-[10px] text-muted-foreground">
        {variant.body.length} {t('chars')}
      </div>
    </div>
  );
}

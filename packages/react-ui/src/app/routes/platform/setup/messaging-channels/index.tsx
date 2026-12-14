import { CommunicationChannel } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Bell,
  CheckCircle2,
  Mail,
  MessageSquare,
  Mic,
  Phone,
  Smartphone,
  XCircle,
} from 'lucide-react';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';

type Requirement = {
  envVar: string;
  present: boolean;
  description: string;
  sensitive?: boolean;
};

type ChannelStatus = {
  channel: CommunicationChannel;
  configured: boolean;
  requirements: Requirement[];
  notes?: string;
};

type VoiceStatus = {
  configured: boolean;
  requirements: Requirement[];
  notes?: string;
};

type StatusResponse = {
  voice: VoiceStatus;
  channels: ChannelStatus[];
};

const CHANNEL_META: Record<CommunicationChannel, { label: string; icon: typeof Mail; description: string }> = {
  [CommunicationChannel.EMAIL]: {
    label: 'Email',
    icon: Mail,
    description: 'Outbound transactional + marketing email via Resend.',
  },
  [CommunicationChannel.SMS]: {
    label: 'SMS',
    icon: MessageSquare,
    description: 'Outbound SMS via Twilio Programmable Messaging.',
  },
  [CommunicationChannel.RCS]: {
    label: 'RCS',
    icon: Smartphone,
    description: 'Rich Communication Services via Twilio. Auto-falls back to SMS where unsupported.',
  },
  [CommunicationChannel.WHATSAPP]: {
    label: 'WhatsApp',
    icon: Phone,
    description: 'WhatsApp Business via Twilio. 24h session window applies for non-template messages.',
  },
  [CommunicationChannel.PUSH]: {
    label: 'Push',
    icon: Bell,
    description: 'FCM HTTP v1 web/Android push. Customers register device tokens via the contact-point API.',
  },
  [CommunicationChannel.VOICE]: {
    label: 'Voice',
    icon: Mic,
    description: 'Outbound bulk dialer through an Agent. Each recipient gets a Twilio call placed by the chosen chatbot.',
  },
};

export default function MessagingChannelsPage() {
  const { data, isLoading } = useQuery<StatusResponse>({
    queryKey: ['messaging-channels-status'],
    queryFn: () => api.get<StatusResponse>('/v1/messaging-channels'),
    staleTime: 30_000,
  });

  return (
    <div className="flex flex-col w-full gap-4">
      <DashboardPageHeader
        title={t('Messaging Channels')}
        description={t(
          'Status for every channel a campaign can send through. Channels are configured via env vars; this page only reads them — restart the server after editing.',
        )}
      />

      {isLoading && (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            {t('Loading channel status…')}
          </CardContent>
        </Card>
      )}

      {data?.voice && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Mic className="size-5" />
                <div>
                  <CardTitle className="text-base">{t('Voice')}</CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {t('Inbound voice agents via Twilio + Deepgram (STT) + TTS provider.')}
                  </p>
                </div>
              </div>
              {data.voice.configured ? (
                <Badge variant="outline" className="border-green-500/40 text-green-600">
                  <CheckCircle2 className="size-3 mr-1" />
                  {t('Configured')}
                </Badge>
              ) : (
                <Badge variant="outline" className="border-destructive/40 text-destructive">
                  <XCircle className="size-3 mr-1" />
                  {t('Missing config')}
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-2 space-y-3">
            <div className="space-y-2">
              {data.voice.requirements.map((req) => (
                <div
                  key={req.envVar}
                  className="flex items-start justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <code className="text-xs font-mono">{req.envVar}</code>
                    <p className="text-xs text-muted-foreground mt-0.5">{req.description}</p>
                  </div>
                  {req.present ? (
                    <CheckCircle2 className="size-4 text-green-500 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="size-4 text-destructive shrink-0 mt-0.5" />
                  )}
                </div>
              ))}
            </div>
            {data.voice.notes && (
              <p className="text-xs text-muted-foreground border-l-2 border-muted-foreground/30 pl-2">
                {data.voice.notes}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {(data?.channels ?? []).map((status) => {
        const meta = CHANNEL_META[status.channel];
        const Icon = meta.icon;
        return (
          <Card key={status.channel}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Icon className="size-5" />
                  <div>
                    <CardTitle className="text-base">{meta.label}</CardTitle>
                    <p className="text-xs text-muted-foreground">{meta.description}</p>
                  </div>
                </div>
                {status.configured ? (
                  <Badge variant="outline" className="border-green-500/40 text-green-600">
                    <CheckCircle2 className="size-3 mr-1" />
                    {t('Configured')}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="border-destructive/40 text-destructive">
                    <XCircle className="size-3 mr-1" />
                    {t('Missing config')}
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="pt-2 space-y-3">
              <div className="space-y-2">
                {status.requirements.map((req) => (
                  <div
                    key={req.envVar}
                    className="flex items-start justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <code className="text-xs font-mono">{req.envVar}</code>
                      <p className="text-xs text-muted-foreground mt-0.5">{req.description}</p>
                    </div>
                    {req.present ? (
                      <CheckCircle2 className="size-4 text-green-500 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="size-4 text-destructive shrink-0 mt-0.5" />
                    )}
                  </div>
                ))}
              </div>
              {status.notes && (
                <p className="text-xs text-muted-foreground border-l-2 border-muted-foreground/30 pl-2">
                  {status.notes}
                </p>
              )}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

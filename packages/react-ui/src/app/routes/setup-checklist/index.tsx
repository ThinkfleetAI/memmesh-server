import { CommunicationChannel } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  Bot,
  CheckCircle2,
  ChevronRight,
  Circle,
  Mail,
  MessageSquare,
  Mic,
  Phone,
  Sparkles,
  Star,
  Workflow,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { aiProviderApi } from '@/features/platform-admin/lib/ai-provider-api';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';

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

type StatusResponse = { voice: VoiceStatus; channels: ChannelStatus[] };

/**
 * Setup checklist — first-mile guided onboarding for new operators.
 *
 * Shows live status of every dependency the platform needs to be useful:
 * email, SMS/voice, push, AI provider, first chatbot, first flow,
 * first phone number purchased. Each step has a one-click "Set up"
 * button that deep-links to the right admin page. Skippable.
 *
 * Designed to be the first page operators see after signing up — but
 * also reachable later from the sidebar so they can come back to
 * unfinished items.
 */
export default function SetupChecklistPage() {
  const navigate = useNavigate();
  const projectId = authenticationSession.getProjectId() ?? '';

  const { data: channelStatus } = useQuery<StatusResponse>({
    queryKey: ['setup-checklist-channels'],
    queryFn: () => api.get<StatusResponse>('/v1/messaging-channels'),
    staleTime: 30_000,
  });

  const { data: aiProviders } = useQuery({
    queryKey: ['setup-checklist-ai-providers'],
    queryFn: () => aiProviderApi.list(),
    staleTime: 30_000,
  });

  const emailReady = channelStatus?.channels.find(
    (c) => c.channel === CommunicationChannel.EMAIL,
  )?.configured ?? false;
  const smsReady = channelStatus?.channels.find(
    (c) => c.channel === CommunicationChannel.SMS,
  )?.configured ?? false;
  const voiceReady = channelStatus?.voice?.configured ?? false;
  const aiReady = (aiProviders ?? []).length > 0;

  const steps: Array<{
    id: string;
    icon: typeof Mail;
    title: string;
    description: string;
    done: boolean;
    cta: string;
    onCta: () => void;
  }> = [
    {
      id: 'ai',
      icon: Sparkles,
      title: t('Connect an AI provider'),
      description: t(
        'Required for chatbots, voice, lead enrichment, and the dashboard AI tile. Claude, OpenAI, or Google.',
      ),
      done: aiReady,
      cta: aiReady ? t('Manage') : t('Add provider'),
      onCta: () => navigate('/platform/setup/ai'),
    },
    {
      id: 'email',
      icon: Mail,
      title: t('Connect email'),
      description: t(
        'Send campaigns, transactional emails, and review requests via Resend.',
      ),
      done: emailReady,
      cta: emailReady ? t('Manage') : t('Set up'),
      onCta: () => navigate('/platform/setup/messaging-channels'),
    },
    {
      id: 'sms',
      icon: MessageSquare,
      title: t('Connect SMS'),
      description: t(
        'Send SMS campaigns and route inbound texts to your chatbots via Twilio.',
      ),
      done: smsReady,
      cta: smsReady ? t('Manage') : t('Set up'),
      onCta: () => navigate('/platform/setup/messaging-channels'),
    },
    {
      id: 'voice',
      icon: Mic,
      title: t('Connect voice (optional)'),
      description: t(
        'Take inbound calls with an AI agent. Needs Deepgram + a TTS provider.',
      ),
      done: voiceReady,
      cta: voiceReady ? t('Manage') : t('Set up'),
      onCta: () => navigate('/platform/setup/messaging-channels'),
    },
    {
      id: 'phone',
      icon: Phone,
      title: t('Buy a phone number'),
      description: t(
        'Required to send SMS, route inbound calls/texts, or run review-request flows.',
      ),
      // We don't have a server-side count for "has the project bought a
      // number" via this view, so we leave this step always-actionable
      // — operators can tell from the chatbot builder whether they've
      // assigned one.
      done: false,
      cta: t('Buy now'),
      onCta: () => navigate(`/projects/${projectId}/phone-numbers`),
    },
    {
      id: 'chatbot',
      icon: Bot,
      title: t('Create your first chatbot'),
      description: t(
        'A bot that answers web visitors, inbound SMS, and (optionally) phone calls.',
      ),
      // No status check yet — link is always-actionable.
      done: false,
      cta: t('Create'),
      onCta: () => navigate(`/projects/${projectId}/chatbots`),
    },
    {
      id: 'flow',
      icon: Workflow,
      title: t('Build your first automation'),
      description: t(
        'Use the guided wizard — three steps, no code. Pick a trigger, pick what should happen, save.',
      ),
      done: false,
      cta: t('Open wizard'),
      onCta: () => navigate(`/projects/${projectId}/flow-wizard`),
    },
    {
      id: 'review',
      icon: Star,
      title: t('Send your first review request'),
      description: t(
        'Open a customer with a phone or email and tap "Send review request" — proven NPS-style flow.',
      ),
      done: false,
      cta: t('Open customers'),
      onCta: () => navigate(`/projects/${projectId}/customers`),
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const totalCount = steps.length;
  const percent = Math.round((completedCount / totalCount) * 100);

  return (
    <div className="container mx-auto py-6 space-y-6 max-w-3xl">
      <DashboardPageHeader
        title={t('Get started')}
        description={t(
          'A quick checklist of the connections and first-actions that make the platform useful. Skippable; come back any time.',
        )}
      />

      <Card>
        <CardContent className="py-4 px-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">
              {t('{done}/{total} complete', { done: completedCount, total: totalCount })}
            </span>
            <span className="text-xs text-muted-foreground">{percent}%</span>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${percent}%` }}
            />
          </div>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {steps.map((step) => {
          const Icon = step.icon;
          return (
            <Card key={step.id} className={step.done ? 'border-emerald-500/30' : ''}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`size-8 rounded-md flex items-center justify-center shrink-0 ${
                        step.done ? 'bg-emerald-500/10' : 'bg-primary/10'
                      }`}
                    >
                      {step.done ? (
                        <CheckCircle2 className="size-4 text-emerald-600" />
                      ) : (
                        <Icon className="size-4 text-primary" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-base">{step.title}</CardTitle>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {step.description}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant={step.done ? 'outline' : 'default'}
                    size="sm"
                    onClick={step.onCta}
                    className="shrink-0 gap-1.5"
                  >
                    {step.done ? (
                      <Circle className="size-3.5 opacity-60" />
                    ) : (
                      <ChevronRight className="size-3.5" />
                    )}
                    {step.cta}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="pt-0" />
            </Card>
          );
        })}
      </div>
    </div>
  );
}

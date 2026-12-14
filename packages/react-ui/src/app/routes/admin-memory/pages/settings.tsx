import { t } from 'i18next';
import { Settings, KeyRound, Plug, CreditCard, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';
import { authenticationSession } from '@/lib/authentication-session';
import { routesThatRequireProjectId } from '@/lib/utils';

import { AdminMemoryShell } from '../shell';

function fmtLimit(n: number | undefined): string {
  if (n === undefined) return '—';
  return n < 0 ? t('Unlimited') : n.toLocaleString();
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2 border-b last:border-b-0 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

function LinkButton({
  to,
  icon: Icon,
  children,
}: {
  to: string;
  icon: typeof KeyRound;
  children: React.ReactNode;
}) {
  return (
    <Button asChild variant="outline" className="justify-start">
      <Link to={authenticationSession.appendProjectRoutePrefix(to)}>
        <Icon className="size-4 mr-2" />
        {children}
      </Link>
    </Button>
  );
}

export default function MemorySettingsPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const { data: usage } = adminMemoryHooks.usePlatformUsage();
  const { data: stats } = adminMemoryHooks.useStats(project.id);

  const embeddingReady =
    stats !== undefined && stats.withoutEmbedding === 0 && stats.total > 0;

  return (
    <AdminMemoryShell>
      <div className="flex items-center gap-2 mb-4">
        <Settings className="size-5" />
        <h2 className="text-lg font-semibold">{t('Settings')}</h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t('Plan & limits')}</CardTitle>
            <CardDescription>
              {t('Your current MemMesh plan and its allowances.')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InfoRow
              label={t('Plan')}
              value={
                <span className="capitalize">
                  {usage?.plan.name || usage?.plan.tier || '—'}
                </span>
              }
            />
            <InfoRow
              label={t('Subjects')}
              value={fmtLimit(usage?.stock.subjects.limit)}
            />
            <InfoRow
              label={t('Predictions / mo')}
              value={fmtLimit(usage?.meters.predictions.limit)}
            />
            <InfoRow
              label={t('Events / mo')}
              value={fmtLimit(usage?.meters.eventsIngested.limit)}
            />
            <div className="pt-3">
              <Button asChild variant="outline" size="sm">
                <Link
                  to={authenticationSession.appendProjectRoutePrefix(
                    routesThatRequireProjectId.agentMemoryUsage,
                  )}
                >
                  <CreditCard className="size-4 mr-1.5" />
                  {t('View usage & billing')}
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t('Engine')}</CardTitle>
            <CardDescription>
              {t('Memory store health for this project.')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <InfoRow
              label={t('Stored memories')}
              value={stats ? stats.total.toLocaleString() : '—'}
            />
            <InfoRow
              label={t('Vector index')}
              value={
                stats
                  ? embeddingReady
                    ? t('Fully indexed')
                    : t('{n} pending', { n: stats.withoutEmbedding })
                  : '—'
              }
            />
            <InfoRow
              label={t('Learned patterns')}
              value={stats ? stats.patternCount.toLocaleString() : '—'}
            />
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-sm">{t('Connections')}</CardTitle>
          <CardDescription>
            {t('Connect tools and manage programmatic access.')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <LinkButton
              to={routesThatRequireProjectId.agentMemoryInstall}
              icon={Plug}
            >
              {t('Connect Claude Code')}
            </LinkButton>
            <LinkButton
              to={routesThatRequireProjectId.agentMemoryApiKeys}
              icon={KeyRound}
            >
              {t('API keys')}
            </LinkButton>
          </div>
          <p className="text-xs text-muted-foreground mt-4">
            {t(
              'Automated capture and retention policies are configured at the engine level — see the self-hosting docs.',
            )}{' '}
            <a
              href="https://docs.memmesh.ai/self-hosting/configuration"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-primary hover:underline"
            >
              {t('Configuration')}
              <ExternalLink className="size-3" />
            </a>
          </p>
        </CardContent>
      </Card>
    </AdminMemoryShell>
  );
}

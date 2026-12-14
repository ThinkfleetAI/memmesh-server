import { MemoryPlatformUsageResponse } from '@activepieces/shared';
import { t } from 'i18next';
import { CreditCard, ExternalLink, Check, Lock } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { billingMutations } from '@/features/billing/lib/billing-hooks';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';

import { AdminMemoryShell } from '../shell';

// Human-readable labels for the memory entitlement feature codes
// (mirrors MemoryFeature in the backend / docs/memory-plan-spec.md).
const FEATURE_LABELS: Record<string, string> = {
  'memory.subjects': 'Subjects',
  'memory.active_triggers': 'Active triggers',
  'memory.events_ingested': 'Event ingestion',
  'memory.predictions': 'Predictions',
  'memory.compliance': 'Compliance tooling',
  'memory.sso': 'SSO / SAML',
  'memory.health_vertical': 'Health vertical',
  'memory.finance_vertical': 'Finance vertical',
  'memory.on_device': 'On-device deployment',
  'memory.vpc_deployment': 'VPC deployment',
  'memory.audit_retention': 'Audit retention',
};

function featureLabel(code: string): string {
  return FEATURE_LABELS[code] ?? code;
}

function fmt(n: number): string {
  return n.toLocaleString();
}

// Meter rendering honors the fail-soft contract: limit -1 = unlimited,
// used -1 = unknown (Lago unreachable).
function MeterCard({
  title,
  description,
  meter,
}: {
  title: string;
  description: string;
  meter: { used: number; limit: number };
}) {
  const unlimited = meter.limit < 0;
  const unknownUsed = meter.used < 0;
  const pct =
    unlimited || unknownUsed || meter.limit === 0
      ? 0
      : Math.min(100, Math.round((meter.used / meter.limit) * 100));
  const near = pct >= 80;

  return (
    <Card className={near ? 'border-orange-300 dark:border-orange-700' : ''}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">{t(title)}</CardTitle>
        <CardDescription className="text-xs">{t(description)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="flex items-baseline justify-between">
          <span className="text-2xl font-bold">
            {unknownUsed ? '—' : fmt(meter.used)}
          </span>
          <span className="text-sm text-muted-foreground">
            {unlimited ? t('Unlimited') : t('of {limit}', { limit: fmt(meter.limit) })}
          </span>
        </div>
        {!unlimited && !unknownUsed && <Progress value={pct} className="h-2" />}
        {unknownUsed && (
          <p className="text-xs text-muted-foreground">
            {t('Live usage unavailable — showing plan limit only.')}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function UsageContent({ usage }: { usage: MemoryPlatformUsageResponse }) {
  const portal = billingMutations.useLagoPortalLink('newTab');

  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <CreditCard className="size-5" />
          <h2 className="text-lg font-semibold">{t('Usage & Billing')}</h2>
        </div>
        <Badge variant="default" className="capitalize">
          {usage.plan.name || usage.plan.tier || usage.plan.code}
        </Badge>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MeterCard
          title="Subjects"
          description="Active canonical entities in memory."
          meter={usage.stock.subjects}
        />
        <MeterCard
          title="Predictions"
          description="This billing period."
          meter={usage.meters.predictions}
        />
        <MeterCard
          title="Events ingested"
          description="Fair-use, this period."
          meter={usage.meters.eventsIngested}
        />
        <MeterCard
          title="Active triggers"
          description="Configured behavior triggers."
          meter={usage.stock.activeTriggers}
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t('Plan')}</CardTitle>
            <CardDescription>
              {t('Manage your MemMesh subscription and payment method.')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">
                {t('Current plan')}
              </span>
              <Badge className="capitalize">
                {usage.plan.name || usage.plan.code}
              </Badge>
            </div>
            <Button
              variant="outline"
              onClick={() => portal.mutate()}
              disabled={portal.isPending}
            >
              <ExternalLink className="size-4 mr-1.5" />
              {t('Manage billing')}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t('Features')}</CardTitle>
            <CardDescription>
              {t('Capabilities included in your current plan.')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {usage.features.available.map((code) => {
                const enabled = usage.features.enabled.includes(code);
                return (
                  <div
                    key={code}
                    className="flex items-center gap-1.5 text-sm"
                  >
                    {enabled ? (
                      <Check className="size-3.5 text-green-500 shrink-0" />
                    ) : (
                      <Lock className="size-3.5 text-muted-foreground shrink-0" />
                    )}
                    <span
                      className={
                        enabled ? '' : 'text-muted-foreground line-through'
                      }
                    >
                      {t(featureLabel(code))}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export default function MemoryUsagePage() {
  const { data: usage, isLoading, isError } = adminMemoryHooks.usePlatformUsage();

  return (
    <AdminMemoryShell>
      {isLoading ? (
        <div className="space-y-6">
          <Skeleton className="h-8 w-48" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-32 w-full" />
            ))}
          </div>
        </div>
      ) : isError || !usage ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{t('Usage & Billing')}</CardTitle>
            <CardDescription>
              {t(
                'Billing data is temporarily unavailable. Please try again shortly.',
              )}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <UsageContent usage={usage} />
      )}
    </AdminMemoryShell>
  );
}

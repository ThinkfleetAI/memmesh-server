import { PlatformRole, ApFlagId } from '@activepieces/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Info } from 'lucide-react';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { aiProviderApi } from '@/features/platform-admin/lib/ai-provider-api';
import { flagsHooks } from '@/hooks/flags-hooks';
import { userHooks } from '@/hooks/user-hooks';

const SUPPORTED_AI_PROVIDERS: Array<{
    provider: string
    displayName: string
    logoUrl: string
    description: string
}> = []
import LockedFeatureGuard from '../../../../components/locked-feature-guard';

// universal-pieces card was tied to the pieces UI. Stub until the
// memory product gets a dedicated AI provider admin card.
const AIProviderCard = (_props: {
  providerInfo: unknown
  providerConfig: unknown
  isDeleting: boolean
  onDelete: (id: string) => void
  onSave: () => void
  allowWrite: boolean
}) => null;

export default function AIProvidersPage() {
  const { data: providers, refetch } = useQuery({
    queryKey: ['ai-providers'],
    queryFn: () => aiProviderApi.list(),
  });
  const { data: currentUser } = userHooks.useCurrentUser();
  const { data: flags } = flagsHooks.useFlags();
  const allowWrite = flags?.[ApFlagId.CAN_CONFIGURE_AI_PROVIDER] === true;

  const { mutate: deleteProvider, isPending: isDeleting } = useMutation({
    mutationFn: (provider: string) => aiProviderApi.delete(provider),
    onSuccess: () => {
      refetch();
    },
  });

  return (
    <LockedFeatureGuard
      featureKey="UNIVERSAL_AI"
      locked={currentUser?.platformRole !== PlatformRole.ADMIN}
      lockTitle={t('Unlock AI')}
      lockDescription={t(
        'Set your AI providers so your users enjoy a seamless building experience with our universal AI pieces',
      )}
    >
      <div className="flex flex-col w-full gap-4">
        <DashboardPageHeader
          title={t('AI Providers')}
          description={
            allowWrite
              ? t(
                  'Set provider credentials that will be used by universal AI pieces, i.e Text AI.',
                )
              : t(
                  'Available AI providers that will be used by universal AI pieces, i.e Text AI.',
                )
          }
        ></DashboardPageHeader>
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>
            {t(
              "Bring your own API keys to use your own AI provider accounts. When configured, AI token usage will be billed directly by the provider and will not count against your plan's AI credit limits.",
            )}
          </AlertDescription>
        </Alert>
        <div className="flex flex-col gap-4">
          {SUPPORTED_AI_PROVIDERS.map((providerDef) => {
            const config = providers?.find(
              (p) => p.provider === providerDef.provider,
            );

            return (
              <AIProviderCard
                key={providerDef.provider}
                providerInfo={providerDef}
                providerConfig={config}
                isDeleting={isDeleting}
                onDelete={(id) => deleteProvider(id)}
                onSave={() => refetch()}
                allowWrite={allowWrite}
              />
            );
          })}
        </div>
      </div>
    </LockedFeatureGuard>
  );
}

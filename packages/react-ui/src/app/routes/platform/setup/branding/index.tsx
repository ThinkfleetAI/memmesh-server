import { t } from 'i18next';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import LockedFeatureGuard from '@/app/components/locked-feature-guard';
import { AppearanceSection } from '@/app/routes/platform/setup/branding/appearance-section';
import { CustomDomainSection } from '@/app/routes/platform/setup/branding/custom-domain-section';
import { platformHooks } from '@/hooks/platform-hooks';

export const BrandingPage = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  return (
    <LockedFeatureGuard
      featureKey="BRANDING"
      locked={!platform.plan.customAppearanceEnabled}
      lockTitle={t('Custom Branding')}
      lockDescription={t(
        'Give your users a fully white-labeled experience by customizing your platform name, logos, colors, and more. Upgrade your plan to unlock custom branding.',
      )}
    >
      <div className="w-full flex flex-col gap-4">
        <DashboardPageHeader
          title={t('Branding')}
          description={t('Customize your platform name, logos, colors, and custom domain.')}
        />
        <AppearanceSection />
        <CustomDomainSection />
      </div>
    </LockedFeatureGuard>
  );
};

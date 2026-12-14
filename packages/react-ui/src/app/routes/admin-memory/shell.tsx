import { t } from 'i18next';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';

/**
 * AdminMemoryShell — page wrapper for the Memory console.
 *
 * The section navigation now lives in the global app sidebar (see
 * `ProjectDashboardSidebar`), so this shell just renders the page header and
 * full-width content. Every Memory sub-route still wraps its page here for the
 * consistent header.
 */
export function AdminMemoryShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col w-full">
      <DashboardPageHeader
        title={t('Memory')}
        description={t('Manage institutional knowledge across your AI agents')}
      />
      <div className="w-full px-4 py-6">{children}</div>
    </div>
  );
}

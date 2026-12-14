import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Cpu, HardDrive, MemoryStick } from 'lucide-react';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { healthApi } from '@/lib/health-api';

import { CheckItem } from './check-item';

export default function SettingsHealthPage() {
  const { data: systemHealth, isPending } = useQuery({
    queryKey: ['system-health'],
    queryFn: () => healthApi.getSystemHealthChecks(),
  });

  const technicalChecks = [
    {
      id: 'disk-size',
      title: t('Disk Size'),
      icon: <HardDrive />,
      isChecked: systemHealth?.disk,
      message: (
        <span>
          {systemHealth?.disk
            ? t(
                'The server has sufficient disk space. At least 30GB of disk space is required for optimal operation.',
              )
            : t(
                'Insufficient disk space. A minimum of 30GB is required for the platform to function properly.',
              )}
        </span>
      ),
      loading: isPending,
      link: '',
    },
    {
      id: 'ram',
      title: t('RAM'),
      icon: <MemoryStick />,
      isChecked: systemHealth?.ram,
      message: (
        <span>
          {systemHealth?.ram
            ? t(
                'The server meets the minimum RAM requirement. At least 4GB RAM is needed for stable performance.',
              )
            : t(
                'Insufficient RAM. A minimum of 4GB RAM is required for optimal operation.',
              )}
        </span>
      ),
      link: '',
      loading: isPending,
    },
    {
      id: 'cpu',
      title: t('CPU Cores'),
      icon: <Cpu />,
      isChecked: systemHealth?.cpu,
      message: (
        <span>
          {systemHealth?.cpu
            ? t(
                'The server has enough CPU resources. At least 1 CPU core is required to run the platform.',
              )
            : t(
                'Not enough CPU resources. At least 1 CPU core is necessary to operate the platform.',
              )}
        </span>
      ),
      link: '',
      loading: isPending,
    },
  ];

  return (
    <div className="flex flex-col w-full gap-4">
      <DashboardPageHeader
        title={t('System Health Status')}
        description={t('Check the status of your platform and its components')}
      />
      {technicalChecks.map((check) => (
        <CheckItem
          key={check.id}
          id={check.id}
          title={check.title}
          isChecked={check.isChecked ?? false}
          message={check.message}
          loading={check.loading ?? false}
          link={check.link}
          icon={check.icon}
        />
      ))}
    </div>
  );
}

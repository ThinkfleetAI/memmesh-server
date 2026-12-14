import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  AlertTriangle,
  Download,
  FileCheck,
  ShieldAlert,
  Trash2,
  User,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { internalErrorToast } from '@/components/ui/sonner';
import { complianceApi } from '@/features/platform-admin/lib/compliance-api';
import { platformUserHooks } from '@/hooks/platform-user-hooks';

export default function CompliancePage() {
  const { data: users } = platformUserHooks.useUsers();
  const [exportUserId, setExportUserId] = useState<string>('');
  const [eraseUserId, setEraseUserId] = useState<string>('');
  const [lastExportDate, setLastExportDate] = useState<string | null>(null);
  const [lastEraseDate, setLastEraseDate] = useState<string | null>(null);
  const [confirmEraseOpen, setConfirmEraseOpen] = useState(false);

  const exportMutation = useMutation({
    mutationFn: () => complianceApi.exportUserData(exportUserId),
    onSuccess: (data) => {
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `user-data-export-${exportUserId}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setLastExportDate(new Date().toISOString());
      toast.success(t('User data exported successfully'));
    },
    onError: () => {
      internalErrorToast();
    },
  });

  const eraseMutation = useMutation({
    mutationFn: () => complianceApi.eraseUserData(eraseUserId),
    onSuccess: (data) => {
      setLastEraseDate(new Date().toISOString());
      setConfirmEraseOpen(false);
      toast.success(
        t('User data erased successfully. {count} fields anonymized.', {
          count: data.fieldsAnonymized,
        }),
      );
    },
    onError: () => {
      setConfirmEraseOpen(false);
      internalErrorToast();
    },
  });

  const userOptions = users?.data ?? [];

  return (
    <div className="flex flex-col w-full">
      <DashboardPageHeader
        title={t('GDPR Compliance')}
        description={t(
          'Manage data subject requests in compliance with GDPR regulations',
        )}
      />

      <div className="grid gap-6 md:grid-cols-2 mt-4 px-4">
        {/* Data Export Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Download className="size-5 text-primary" />
              <CardTitle className="text-lg">
                {t('Data Export (GDPR Article 15)')}
              </CardTitle>
            </div>
            <CardDescription>
              {t(
                'Export all personal data associated with a user. The data will be downloaded as a JSON file containing all user information, flows, connections, and activity logs.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">{t('Select User')}</label>
              <Select value={exportUserId} onValueChange={setExportUserId}>
                <SelectTrigger>
                  <SelectValue placeholder={t('Choose a user...')} />
                </SelectTrigger>
                <SelectContent>
                  {userOptions.map((user) => (
                    <SelectItem key={user.id} value={user.id}>
                      <span className="flex items-center gap-2">
                        <User className="size-3" />
                        {user.email}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              onClick={() => exportMutation.mutate()}
              disabled={!exportUserId || exportMutation.isPending}
              loading={exportMutation.isPending}
              className="w-full"
            >
              <Download className="size-4 mr-2" />
              {t('Export Data')}
            </Button>

            {lastExportDate && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Badge variant="success">{t('Exported')}</Badge>
                <span>
                  {t('Last export: {date}', {
                    date: new Date(lastExportDate).toLocaleString(),
                  })}
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Data Erasure Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Trash2 className="size-5 text-destructive" />
              <CardTitle className="text-lg">
                {t('Data Erasure (GDPR Article 17)')}
              </CardTitle>
            </div>
            <CardDescription>
              {t(
                'Permanently anonymize all personal data for a user. This action complies with the right to be forgotten and cannot be reversed.',
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">{t('Select User')}</label>
              <Select value={eraseUserId} onValueChange={setEraseUserId}>
                <SelectTrigger>
                  <SelectValue placeholder={t('Choose a user...')} />
                </SelectTrigger>
                <SelectContent>
                  {userOptions.map((user) => (
                    <SelectItem key={user.id} value={user.id}>
                      <span className="flex items-center gap-2">
                        <User className="size-3" />
                        {user.email}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3">
              <AlertTriangle className="size-4 text-destructive mt-0.5 shrink-0" />
              <p className="text-xs text-destructive">
                {t(
                  'This action is irreversible. All personal data will be permanently anonymized. The user will no longer be able to access their account. Audit logs will be preserved with anonymized identifiers for compliance purposes.',
                )}
              </p>
            </div>

            <Button
              variant="destructive"
              onClick={() => setConfirmEraseOpen(true)}
              disabled={!eraseUserId || eraseMutation.isPending}
              loading={eraseMutation.isPending}
              className="w-full"
            >
              <ShieldAlert className="size-4 mr-2" />
              {t('Erase Data')}
            </Button>

            {lastEraseDate && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Badge variant="destructive">{t('Erased')}</Badge>
                <span>
                  {t('Last erasure: {date}', {
                    date: new Date(lastEraseDate).toLocaleString(),
                  })}
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Compliance Information */}
      <div className="px-4 mt-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <FileCheck className="size-5 text-primary" />
              <CardTitle className="text-lg">
                {t('Compliance Information')}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1">
                <p className="text-sm font-medium">{t('Data Retention')}</p>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Personal data is retained until a deletion request is processed. Audit logs are retained for the configured retention period.',
                  )}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">{t('Data Portability')}</p>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Data exports are provided in machine-readable JSON format, supporting GDPR Article 20 (Right to Data Portability).',
                  )}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">{t('Audit Trail')}</p>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'All compliance actions are logged in the audit trail with tamper-proof signatures for regulatory accountability.',
                  )}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Erasure Confirmation Dialog */}
      <Dialog open={confirmEraseOpen} onOpenChange={setConfirmEraseOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="size-5" />
              {t('Confirm Data Erasure')}
            </DialogTitle>
            <DialogDescription>
              {t(
                'You are about to permanently anonymize all personal data for user: {email}. This action cannot be undone.',
                {
                  email:
                    userOptions.find((u) => u.id === eraseUserId)?.email ??
                    eraseUserId,
                },
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3">
            <AlertTriangle className="size-4 text-destructive mt-0.5 shrink-0" />
            <div className="text-sm text-destructive space-y-1">
              <p>{t('This will:')}</p>
              <ul className="list-disc list-inside text-xs space-y-0.5">
                <li>{t('Anonymize all personal identifiers')}</li>
                <li>{t('Remove email and name from all records')}</li>
                <li>{t('Invalidate all active sessions')}</li>
                <li>{t('Disable the user account permanently')}</li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmEraseOpen(false)}
            >
              {t('Cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => eraseMutation.mutate()}
              disabled={eraseMutation.isPending}
              loading={eraseMutation.isPending}
            >
              {t('Permanently Erase Data')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import {
  AlertTriangle,
  Fingerprint,
  Info,
  Shield,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { mfaApi } from '@/features/platform-admin/lib/mfa-api';

export function MfaPage() {
  const queryClient = useQueryClient();

  const { data: config, isLoading } = useQuery({
    queryKey: ['cognito-mfa-config'],
    queryFn: mfaApi.getConfig,
  });

  const [mfaMode, setMfaMode] = useState<'OFF' | 'ON' | 'OPTIONAL' | ''>('');
  const [softwareToken, setSoftwareToken] = useState(true);

  const currentMode = config?.mfaConfiguration ?? 'OFF';

  const updateMutation = useMutation({
    mutationFn: mfaApi.setConfig,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cognito-mfa-config'] });
      toast.success(t('MFA configuration updated'));
    },
    onError: () => {
      toast.error(t('Failed to update MFA configuration'));
    },
  });

  if (!config?.configured && !isLoading) {
    return (
      <div className="flex flex-col w-full">
        <DashboardPageHeader
          title={t('Multi-Factor Authentication')}
          description={t('Manage MFA settings for your platform')}
        />
        <Alert className="mx-6 mt-4">
          <Info className="size-4" />
          <AlertTitle>{t('Identity Provider Not Configured')}</AlertTitle>
          <AlertDescription>
            {t('MFA is managed through your identity provider (AWS Cognito). Configure OIDC settings to enable MFA management.')}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full">
      <DashboardPageHeader
        title={t('Multi-Factor Authentication')}
        description={t('Enforce MFA across your platform to protect all user accounts')}
      />

      <div className="p-6 space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-primary/10">
                  <Fingerprint className="size-5 text-primary" />
                </div>
                <div>
                  <CardTitle className="text-lg">{t('MFA Status')}</CardTitle>
                  <CardDescription>
                    {t('Current MFA enforcement policy for all platform users')}
                  </CardDescription>
                </div>
              </div>
              <Badge variant={currentMode === 'OFF' ? 'destructive' : 'success'} className="text-sm px-3 py-1">
                {currentMode === 'OFF' && <><ShieldOff className="size-3.5 mr-1.5" />{t('Disabled')}</>}
                {currentMode === 'ON' && <><ShieldCheck className="size-3.5 mr-1.5" />{t('Required')}</>}
                {currentMode === 'OPTIONAL' && <><Shield className="size-3.5 mr-1.5" />{t('Optional')}</>}
              </Badge>
            </div>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('MFA Policy')}</CardTitle>
            <CardDescription>
              {t('Control whether MFA is required, optional, or disabled for all users.')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label>{t('MFA Enforcement')}</Label>
              <Select
                defaultValue={currentMode}
                onValueChange={(v) => setMfaMode(v as 'OFF' | 'ON' | 'OPTIONAL')}
              >
                <SelectTrigger className="w-[300px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="OFF">{t('Disabled — No MFA')}</SelectItem>
                  <SelectItem value="OPTIONAL">{t('Optional — Users can opt in')}</SelectItem>
                  <SelectItem value="ON">{t('Required — All users must enable MFA')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label>{t('Authenticator App (TOTP)')}</Label>
                <p className="text-sm text-muted-foreground">
                  {t('Google Authenticator, Authy, or similar apps')}
                </p>
              </div>
              <Switch checked={softwareToken} onCheckedChange={setSoftwareToken} />
            </div>

            {(mfaMode || currentMode) === 'ON' && (
              <Alert>
                <AlertTriangle className="size-4" />
                <AlertTitle>{t('Caution')}</AlertTitle>
                <AlertDescription>
                  {t('Requiring MFA will force all users to set up multi-factor authentication on their next login.')}
                </AlertDescription>
              </Alert>
            )}

            <Button
              onClick={() => updateMutation.mutate({
                mfaConfiguration: mfaMode || currentMode,
                enableSoftwareToken: softwareToken,
              })}
              disabled={updateMutation.isPending}
            >
              {updateMutation.isPending ? t('Saving...') : t('Save MFA Policy')}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default MfaPage;

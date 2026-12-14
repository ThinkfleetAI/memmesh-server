import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Globe, Plus, Trash, AlertTriangle } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
import {
  Alert,
  AlertDescription,
} from '@/components/ui/alert';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { platformHooks } from '@/hooks/platform-hooks';
import { platformApi } from '@/lib/platforms-api';
import { authenticationSession } from '@/lib/authentication-session';

type IpAllowlistEntry = {
  cidr: string;
  description: string;
};

const CIDR_REGEX =
  /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/;

function isValidCidr(value: string): boolean {
  if (!CIDR_REGEX.test(value)) return false;
  const parts = value.split('/');
  const octets = parts[0].split('.').map(Number);
  if (octets.some((o) => o < 0 || o > 255)) return false;
  if (parts[1] !== undefined) {
    const prefix = Number(parts[1]);
    if (prefix < 0 || prefix > 32) return false;
  }
  return true;
}

const IpAllowlistPage = () => {
  const queryClient = useQueryClient();
  const { platform, setCurrentPlatform } = platformHooks.useCurrentPlatform();
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [newCidr, setNewCidr] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [cidrError, setCidrError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const entries: IpAllowlistEntry[] = (() => {
    try {
      const raw = (platform as Record<string, unknown>).ipAllowlist;
      if (Array.isArray(raw)) return raw as IpAllowlistEntry[];
      if (typeof raw === 'string') return JSON.parse(raw) as IpAllowlistEntry[];
      return [];
    } catch {
      return [];
    }
  })();

  const saveEntries = async (newEntries: IpAllowlistEntry[]) => {
    setIsSaving(true);
    try {
      const platformId = authenticationSession.getPlatformId();
      if (!platformId) throw new Error('No platform id');
      const updated = await platformApi.update(
        { ipAllowlist: JSON.stringify(newEntries) } as never,
        platformId,
      );
      setCurrentPlatform(queryClient, updated);
      queryClient.invalidateQueries({ queryKey: ['platform'] });
    } catch {
      toast.error(t('Failed to update IP allowlist'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleAdd = async () => {
    if (!isValidCidr(newCidr)) {
      setCidrError(t('Invalid CIDR format. Example: 10.0.0.0/24 or 192.168.1.1'));
      return;
    }
    if (entries.some((e) => e.cidr === newCidr)) {
      setCidrError(t('This CIDR range already exists'));
      return;
    }
    const newEntries = [
      ...entries,
      { cidr: newCidr, description: newDescription },
    ];
    await saveEntries(newEntries);
    toast.success(t('IP range added successfully'));
    setAddDialogOpen(false);
    setNewCidr('');
    setNewDescription('');
    setCidrError('');
  };

  const handleDelete = async (cidr: string) => {
    const newEntries = entries.filter((e) => e.cidr !== cidr);
    await saveEntries(newEntries);
    toast.success(t('IP range removed'));
  };

  return (
    <div className="flex-col w-full">
      <DashboardPageHeader
        title={t('IP Allowlist')}
        description={t(
          'Restrict platform access to specific IP addresses or CIDR ranges.',
        )}
      >
        <Button
          size="sm"
          className="flex items-center justify-center gap-2"
          onClick={() => {
            setNewCidr('');
            setNewDescription('');
            setCidrError('');
            setAddDialogOpen(true);
          }}
        >
          <Plus className="size-4" />
          {t('Add IP Range')}
        </Button>
      </DashboardPageHeader>
      <div className="p-6 space-y-6">
        <Alert>
          <AlertTriangle className="size-4" />
          <AlertDescription>
            {t(
              'An empty allowlist means all IP addresses are allowed. Adding entries will restrict access to only the listed ranges. Requires AP_IP_ALLOWLIST_ENABLED=true on the server.',
            )}
          </AlertDescription>
        </Alert>

        {entries.length === 0 ? (
          <Card>
            <CardContent className="py-12 flex flex-col items-center justify-center text-center">
              <Globe className="size-14 text-muted-foreground mb-4" />
              <h3 className="text-lg font-semibold mb-1">
                {t('No IP restrictions')}
              </h3>
              <p className="text-sm text-muted-foreground max-w-sm">
                {t(
                  'All IP addresses are currently allowed. Add a CIDR range to restrict access.',
                )}
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Globe className="size-5" />
                {t('Allowed IP Ranges')}
              </CardTitle>
              <CardDescription>
                {t('{count} range(s) configured', {
                  count: entries.length,
                })}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="divide-y">
                {entries.map((entry) => (
                  <div
                    key={entry.cidr}
                    className="flex items-center justify-between py-3"
                  >
                    <div className="flex flex-col">
                      <span className="font-mono text-sm font-medium">
                        {entry.cidr}
                      </span>
                      {entry.description && (
                        <span className="text-sm text-muted-foreground">
                          {entry.description}
                        </span>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      disabled={isSaving}
                      onClick={() => handleDelete(entry.cidr)}
                    >
                      <Trash className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Add IP Range Dialog */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('Add IP Range')}</DialogTitle>
            <DialogDescription>
              {t(
                'Enter a CIDR range to allow. Use /32 for a single IP address.',
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t('CIDR Range')}</Label>
              <Input
                placeholder="10.0.0.0/24"
                value={newCidr}
                onChange={(e) => {
                  setNewCidr(e.target.value.trim());
                  setCidrError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleAdd();
                  }
                }}
              />
              {cidrError && (
                <p className="text-sm text-destructive">{cidrError}</p>
              )}
            </div>
            <div className="space-y-2">
              <Label>{t('Description (optional)')}</Label>
              <Input
                placeholder={t('e.g., Office network')}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setAddDialogOpen(false)}
            >
              {t('Cancel')}
            </Button>
            <Button
              disabled={!newCidr || isSaving}
              loading={isSaving}
              onClick={handleAdd}
            >
              {t('Add Range')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

IpAllowlistPage.displayName = 'IpAllowlistPage';
export { IpAllowlistPage };

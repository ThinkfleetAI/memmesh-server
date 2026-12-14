import { CustomDomain, CustomDomainStatus } from '@activepieces/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Globe, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { RequestTrial } from '@/app/components/request-trial';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmationDeleteDialog } from '@/components/delete-dialog';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { platformHooks } from '@/hooks/platform-hooks';
import { customDomainsApi } from '@/lib/custom-domains-api';

const QUERY_KEY = ['custom-domains'];

const AddDomainDialog = ({ onAdded }: { onAdded: () => void }) => {
  const [open, setOpen] = useState(false);
  const form = useForm<{ domain: string }>({
    defaultValues: { domain: '' },
  });

  const { mutate: createDomain, isPending } = useMutation({
    mutationFn: (domain: string) => customDomainsApi.create(domain),
    onSuccess: () => {
      toast.success(t('Domain added successfully.'));
      form.reset();
      setOpen(false);
      onAdded();
    },
    onError: () => {
      form.setError('domain', {
        message: t('That domain is already in use or invalid.'),
      });
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default">
          <Plus className="mr-2 size-4" />
          {t('Add Domain')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Add Custom Domain')}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form
            className="grid space-y-4"
            onSubmit={form.handleSubmit((values) =>
              createDomain(values.domain),
            )}
          >
            <FormField
              name="domain"
              render={({ field }) => (
                <FormItem className="grid space-y-2">
                  <Label htmlFor="domain">{t('Domain')}</Label>
                  <Input
                    {...field}
                    id="domain"
                    placeholder="app.yourdomain.com"
                    className="rounded-sm"
                    autoComplete="off"
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          </form>
        </Form>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              form.reset();
              setOpen(false);
            }}
          >
            {t('Cancel')}
          </Button>
          <Button
            loading={isPending}
            disabled={isPending}
            onClick={form.handleSubmit((values) =>
              createDomain(values.domain),
            )}
          >
            {t('Add')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const StatusBadge = ({ status }: { status: CustomDomainStatus }) => {
  if (status === CustomDomainStatus.ACTIVE) {
    return (
      <Badge variant="default" className="bg-success/15 text-success border-success/30">
        {t('Active')}
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      {t('Pending')}
    </Badge>
  );
};

export const CustomDomainSection = () => {
  const { platform } = platformHooks.useCurrentPlatform();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => customDomainsApi.list(),
    enabled: platform.plan.customDomainsEnabled,
  });

  const domains: CustomDomain[] = data?.data ?? [];

  return (
    <div className="space-y-4">
      <Separator className="my-2" />
      <div className="flex items-center justify-between">
        <div>
          <div className="text-base font-semibold">{t('Custom Domain')}</div>
          <p className="text-sm text-muted-foreground mt-1">
            {t('Serve your platform from your own domain.')}
          </p>
        </div>
        {platform.plan.customDomainsEnabled && (
          <AddDomainDialog
            onAdded={() =>
              queryClient.invalidateQueries({ queryKey: QUERY_KEY })
            }
          />
        )}
      </div>

      {!platform.plan.customDomainsEnabled ? (
        <div className="rounded-lg border border-dashed p-6 flex flex-col items-center gap-3 text-center">
          <Globe className="size-8 text-muted-foreground/50" />
          <div>
            <p className="text-sm font-medium">{t('Custom domains require a paid plan')}</p>
            <p className="text-sm text-muted-foreground mt-1">
              {t('Upgrade to serve your platform from your own domain.')}
            </p>
          </div>
          <RequestTrial featureKey="BRANDING" />
        </div>
      ) : isLoading ? (
        <div className="text-sm text-muted-foreground">{t('Loading...')}</div>
      ) : domains.length === 0 ? (
        <div className="rounded-lg border border-dashed p-6 flex flex-col items-center gap-3 text-center">
          <Globe className="size-8 text-muted-foreground/50" />
          <div>
            <p className="text-sm font-medium">{t('No custom domains yet')}</p>
            <p className="text-sm text-muted-foreground mt-1">
              {t('Add a domain to get started.')}
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-lg border divide-y">
          {domains.map((domain) => (
            <div
              key={domain.id}
              className="flex items-center justify-between px-4 py-3"
            >
              <div className="flex items-center gap-3">
                <Globe className="size-4 text-muted-foreground" />
                <span className="text-sm font-medium">{domain.domain}</span>
                <StatusBadge status={domain.status} />
              </div>
              <ConfirmationDeleteDialog
                title={t('Remove Domain')}
                message={t(
                  'Are you sure you want to remove {domain}? This cannot be undone.',
                  { domain: domain.domain },
                )}
                entityName={domain.domain}
                mutationFn={async () => {
                  await customDomainsApi.delete(domain.id);
                  await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
                  toast.success(t('Domain removed.'));
                }}
              >
                <Button variant="ghost" size="icon" className="size-8">
                  <Trash2 className="size-4 text-muted-foreground" />
                </Button>
              </ConfirmationDeleteDialog>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

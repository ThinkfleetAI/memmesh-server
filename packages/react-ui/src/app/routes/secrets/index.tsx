import {
  type CreateSecretRequest,
  type PlatformSecret,
  SecretType,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Copy, Eye, EyeOff, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Alert, AlertDescription } from '@/components/ui/alert';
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
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { projectSecretApi } from '@/features/secrets/lib/secret-api';
import { projectSecretHooks } from '@/features/secrets/lib/secret-hooks';
import { authenticationSession } from '@/lib/authentication-session';

type CreateSecretForm = {
  name: string;
  secretType: SecretType;
  value: string;
};

/** Render a revealed value record as copy-pasteable text. */
function formatValue(value: Record<string, string>): string {
  const keys = Object.keys(value);
  if (keys.length === 1) return value[keys[0]];
  return keys.map((k) => `${k}=${value[k]}`).join('\n');
}

export default function SecretsPage() {
  const projectId = authenticationSession.getProjectId()!;
  const { data: secrets, isLoading } = projectSecretHooks.useList(projectId);
  const createMutation = projectSecretHooks.useCreate(projectId);
  const deleteMutation = projectSecretHooks.useDelete(projectId);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, string>>({});

  const form = useForm<CreateSecretForm>({
    defaultValues: { name: '', secretType: SecretType.API_KEY, value: '' },
  });

  const onSubmit = async (values: CreateSecretForm) => {
    const body: CreateSecretRequest = {
      name: values.name.trim(),
      secretType: values.secretType,
      // Stored as an encrypted record; single-field for the common case.
      value: { value: values.value },
    };
    try {
      await createMutation.mutateAsync(body);
      setDialogOpen(false);
      form.reset({ name: '', secretType: SecretType.API_KEY, value: '' });
      toast.success(t('Secret saved (encrypted)'));
    } catch (err) {
      toast.error(t('Failed to save secret'), {
        description: String(err instanceof Error ? err.message : err),
      });
    }
  };

  const onReveal = async (secret: PlatformSecret) => {
    if (revealed[secret.id] !== undefined) {
      setRevealed((prev) => {
        const next = { ...prev };
        delete next[secret.id];
        return next;
      });
      return;
    }
    try {
      const full = await projectSecretApi.reveal(projectId, secret.id);
      setRevealed((prev) => ({ ...prev, [secret.id]: formatValue(full.value) }));
    } catch (err) {
      toast.error(t('Reveal failed'), {
        description: String(err instanceof Error ? err.message : err),
      });
    }
  };

  const onCopy = async (secret: PlatformSecret) => {
    try {
      const text =
        revealed[secret.id] ??
        formatValue((await projectSecretApi.reveal(projectId, secret.id)).value);
      await navigator.clipboard.writeText(text);
      toast.success(t('Copied to clipboard'));
    } catch (err) {
      toast.error(t('Copy failed'), {
        description: String(err instanceof Error ? err.message : err),
      });
    }
  };

  const onDelete = async (secret: PlatformSecret) => {
    if (
      !confirm(
        t('Delete "{name}"? This cannot be undone.', { name: secret.name }),
      )
    )
      return;
    try {
      await deleteMutation.mutateAsync(secret.id);
      toast.success(t('Secret deleted'));
    } catch (err) {
      toast.error(t('Delete failed'), {
        description: String(err instanceof Error ? err.message : err),
      });
    }
  };

  const items = secrets ?? [];

  return (
    <div className="container mx-auto py-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <KeyRound className="w-6 h-6" /> {t('Secrets')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'Store credentials (API keys, passwords, tokens) encrypted at rest. Agents reference them via the secrets broker without ever seeing the value; you can reveal your own here.',
            )}
          </p>
        </div>
        <Button onClick={() => setDialogOpen(true)}>
          <Plus className="w-4 h-4 mr-1" /> {t('New secret')}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('Stored secrets')}</CardTitle>
          <CardDescription>
            {t('Values are shown only when you reveal them.')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && (
            <p className="text-sm text-muted-foreground">{t('Loading...')}</p>
          )}
          {!isLoading && items.length === 0 && (
            <Alert>
              <AlertDescription>
                {t('No secrets yet. Click "New secret" to add your first one.')}
              </AlertDescription>
            </Alert>
          )}
          <div className="space-y-2">
            {items.map((secret) => (
              <div
                key={secret.id}
                className="rounded-md border p-3 flex items-start gap-3"
              >
                <KeyRound className="w-4 h-4 mt-1 text-muted-foreground" />
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium">{secret.name}</span>
                    <Badge variant="outline" className="text-xs">
                      {secret.secretType}
                    </Badge>
                    <Badge variant="outline" className="text-xs">
                      {secret.provider}
                    </Badge>
                  </div>
                  {revealed[secret.id] !== undefined && (
                    <code className="mt-2 inline-block bg-muted px-2 py-1 rounded font-mono text-xs break-all whitespace-pre-wrap select-all">
                      {revealed[secret.id]}
                    </code>
                  )}
                </div>
                {secret.provider === 'internal' && (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => onReveal(secret)}
                      title={t('Reveal')}
                    >
                      {revealed[secret.id] !== undefined ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => onCopy(secret)}
                      title={t('Copy')}
                    >
                      <Copy className="w-4 h-4" />
                    </Button>
                  </>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => onDelete(secret)}
                  title={t('Delete')}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{t('Add secret')}</DialogTitle>
            <DialogDescription>
              {t('The value is encrypted immediately and never shown in listings.')}
            </DialogDescription>
          </DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
              <FormField
                control={form.control}
                name="name"
                rules={{ required: true, minLength: 1 }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Name')}</FormLabel>
                    <FormControl>
                      <Input placeholder="aws-prod" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="secretType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Type')}</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {Object.values(SecretType).map((tp) => (
                          <SelectItem key={tp} value={tp}>
                            {tp}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="value"
                rules={{ required: true, minLength: 1 }}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('Value')}</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        placeholder={t('secret value')}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                >
                  {t('Cancel')}
                </Button>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? t('Saving…') : t('Save')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

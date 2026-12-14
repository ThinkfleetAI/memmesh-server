import { BrainStatus, BrainVisibility, Permission } from '@activepieces/shared';
import { t } from 'i18next';
import { Brain as BrainIcon, Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { LoadingSpinner } from '@/components/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { zodResolver } from '@/lib/zod-resolver';

import { brainsHooks } from '../../../features/brains/lib/brains-hooks';

const createBrainSchema = z.object({
  externalId: z
    .string()
    .min(1, t('A slug is required'))
    .regex(/^[a-z0-9-]+$/, t('Lowercase letters, numbers and dashes only')),
  name: z.string().min(1, t('A name is required')),
  domain: z.string().optional(),
  visibility: z.nativeEnum(BrainVisibility).optional(),
});
type CreateBrainForm = z.infer<typeof createBrainSchema>;

const statusVariant = (status: BrainStatus) =>
  status === BrainStatus.PUBLISHED ? 'success' : 'outline';

const visibilityVariant = (v: BrainVisibility) =>
  v === BrainVisibility.PUBLIC ? 'default' : 'outline';

const CreateBrainDialog = ({ projectId }: { projectId: string }) => {
  const [open, setOpen] = useState(false);
  const create = brainsHooks.useCreate(projectId);
  const navigate = useNavigate();
  const form = useForm<CreateBrainForm>({
    resolver: zodResolver(createBrainSchema),
    defaultValues: {
      externalId: '',
      name: '',
      domain: '',
      visibility: BrainVisibility.PRIVATE,
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    create.mutate(
      {
        externalId: values.externalId,
        name: values.name,
        domain: values.domain || undefined,
        visibility: values.visibility,
      },
      {
        onSuccess: (brain) => {
          setOpen(false);
          form.reset();
          toast.success(t('Brain created'));
          navigate(
            authenticationSession.appendProjectRoutePrefix(
              `/brains/${brain.id}`,
            ),
          );
        },
      },
    );
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2">
          <Plus className="h-4 w-4" />
          {t('Create brain')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('Create brain')}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <FormField
              control={form.control}
              name="externalId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Slug')}</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="sec-edgar-financials"
                      {...field}
                      onChange={(e) =>
                        // Slugify as they type so the value is always valid
                        // (lowercase, digits, dashes) — "SEC" -> "sec".
                        field.onChange(
                          e.target.value
                            .toLowerCase()
                            .replace(/[^a-z0-9-]+/g, '-'),
                        )
                      }
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Name')}</FormLabel>
                  <FormControl>
                    <Input placeholder={t('SEC EDGAR Financials')} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="domain"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Domain')}</FormLabel>
                  <FormControl>
                    <Input placeholder={t('finance')} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="visibility"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Visibility')}</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value={BrainVisibility.PRIVATE}>
                        {t('Private')}
                      </SelectItem>
                      <SelectItem value={BrainVisibility.UNLISTED}>
                        {t('Unlisted')}
                      </SelectItem>
                      <SelectItem value={BrainVisibility.PUBLIC}>
                        {t('Public')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <DialogFooter>
              <Button type="submit" loading={create.isPending}>
                {t('Create')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};

export const BrainsPage = () => {
  const projectId = authenticationSession.getProjectId() ?? '';
  const { checkAccess } = useAuthorization();
  const { data: page, isLoading } = brainsHooks.useList(projectId);
  const navigate = useNavigate();
  const canWrite = checkAccess(Permission.WRITE_BRAIN);

  return (
    <div className="flex flex-col gap-6 p-6 max-w-5xl">
      <div className="flex items-center gap-4">
        <BrainIcon className="h-10 w-10" />
        <div>
          <h1 className="text-2xl font-semibold">{t('Brains')}</h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'Publish and manage the memory brains this workspace exposes to the marketplace.',
            )}
          </p>
        </div>
        {canWrite && (
          <div className="ml-auto">
            <CreateBrainDialog projectId={projectId} />
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center p-8">
          <LoadingSpinner />
        </div>
      ) : !page || page.data.length === 0 ? (
        <div className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
          {t('No brains yet. Create one to start publishing memory.')}
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('Name')}</TableHead>
                <TableHead>{t('Slug')}</TableHead>
                <TableHead>{t('Domain')}</TableHead>
                <TableHead>{t('Version')}</TableHead>
                <TableHead>{t('Visibility')}</TableHead>
                <TableHead>{t('Status')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {page.data.map((brain) => (
                <TableRow
                  key={brain.id}
                  className="cursor-pointer"
                  onClick={() =>
                    navigate(
                      authenticationSession.appendProjectRoutePrefix(
                        `/brains/${brain.id}`,
                      ),
                    )
                  }
                >
                  <TableCell className="font-medium">{brain.name}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {brain.externalId}
                  </TableCell>
                  <TableCell>{brain.domain ?? '—'}</TableCell>
                  <TableCell>{brain.version}</TableCell>
                  <TableCell>
                    <Badge variant={visibilityVariant(brain.visibility)}>
                      {brain.visibility}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={statusVariant(brain.status)}>
                      {brain.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
};

export default BrainsPage;

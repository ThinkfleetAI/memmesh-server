import {
  ApiKeyResponseWithValue,
  MEMORY_API_SCOPE_CATALOG,
  Permission,
  SCOPE_TO_PERMISSIONS,
} from '@activepieces/shared';
import { typeboxResolver } from '@hookform/resolvers/typebox';
import { Type, Static } from '@sinclair/typebox';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';
import { useForm } from 'react-hook-form';

import { CopyToClipboardInput } from '@/components/custom/clipboard/copy-to-clipboard';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { apiKeyApi } from '@/features/platform-admin/lib/api-key-api';
import { projectCollectionUtils } from '@/hooks/project-collection';

// Permission groups — drive off the canonical Permission enum so new
// permissions added there automatically surface here (just add a group
// mapping below if a fresh resource family is introduced).
export type PermissionEntry = { value: Permission; label: string };
export type PermissionGroup = { heading: string; perms: PermissionEntry[] };

// Grantable permission groups, DERIVED from the canonical scope catalog in
// shared (MEMORY_API_SCOPE_CATALOG) — the same single source the project
// api-keys page and the server `/scopes` endpoint render. Each catalog scope
// maps to its namesake permission (the first entry in SCOPE_TO_PERMISSIONS; any
// others are back-compat grants, e.g. memory:write also granting WRITE_BRAIN).
// Adding a capability = adding one row to the shared catalog — nothing is
// hardcoded here, so this platform dialog can never drift from the real set
// (which is exactly the bug that hid the Brain scopes before).
// Exported so the edit dialog offers exactly the same catalog — the two must
// never drift, or a key could be created with a permission it can't be edited
// back to.
export const PERMISSION_GROUPS: PermissionGroup[] = (() => {
  const byGroup = new Map<string, PermissionEntry[]>();
  for (const info of MEMORY_API_SCOPE_CATALOG) {
    const permission = SCOPE_TO_PERMISSIONS[info.scope]?.[0];
    if (!permission) continue;
    const perms = byGroup.get(info.group) ?? [];
    perms.push({ value: permission, label: info.label });
    byGroup.set(info.group, perms);
  }
  return Array.from(byGroup, ([heading, perms]) => ({ heading, perms }));
})();

const AVAILABLE_PERMISSIONS: PermissionEntry[] = PERMISSION_GROUPS.flatMap(
  (g) => g.perms,
);

type NewApiKeyDialogProps = {
  children: React.ReactNode;
  onCreate: () => void;
};
const FormSchema = Type.Object({
  displayName: Type.String({
    minLength: 1,
    errorMessage: t('Name is required'),
  }),
});

type FormSchema = Static<typeof FormSchema>;

export const NewApiKeyDialog = ({
  children,
  onCreate,
}: NewApiKeyDialogProps) => {
  const [open, setOpen] = useState(false);
  const [apiKey, setApiKey] = useState<ApiKeyResponseWithValue | undefined>(
    undefined,
  );
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [allProjects, setAllProjects] = useState(true);

  const form = useForm<FormSchema>({
    resolver: typeboxResolver(FormSchema),
  });

  const { data: projects } = projectCollectionUtils.useAll();

  const { mutate, isPending } = useMutation({
    mutationFn: () =>
      apiKeyApi.create({
        displayName: form.getValues().displayName,
        permissions:
          selectedPermissions.length > 0 ? selectedPermissions : undefined,
        projectIds:
          !allProjects && selectedProjectIds.length > 0
            ? selectedProjectIds
            : undefined,
      }),
    onSuccess: (apiKey) => {
      setApiKey(apiKey);
      onCreate();
    },
  });

  const togglePermission = (permission: string) => {
    setSelectedPermissions((prev) =>
      prev.includes(permission)
        ? prev.filter((p) => p !== permission)
        : [...prev, permission],
    );
  };

  const toggleProjectId = (projectId: string) => {
    setSelectedProjectIds((prev) =>
      prev.includes(projectId)
        ? prev.filter((p) => p !== projectId)
        : [...prev, projectId],
    );
  };

  const handleReset = () => {
    form.reset();
    setSelectedPermissions([]);
    setSelectedProjectIds([]);
    setAllProjects(true);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        setOpen(open);
        handleReset();
      }}
    >
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {apiKey ? t('API Key Created') : t('Create API Key')}
          </DialogTitle>
        </DialogHeader>
        {apiKey && (
          <>
            <div className="p-4">
              <div className="flex flex-col items-start gap-2">
                <span className="text-md">
                  {t(
                    'Please save this secret key somewhere safe and accessible. For security reasons,',
                  )}{' '}
                  <span className="font-semibold">
                    {t(
                      "you won't be able to view it again after closing this dialog.",
                    )}
                  </span>
                </span>
                <CopyToClipboardInput
                  useInput={true}
                  textToCopy={apiKey.value}
                  fileName={`${apiKey.displayName}`}
                />
              </div>
            </div>
            <DialogFooter>
              <Button
                variant={'accent'}
                onClick={() => {
                  setApiKey(undefined);
                  setOpen(false);
                }}
                type="button"
              >
                {t('Done')}
              </Button>
            </DialogFooter>
          </>
        )}
        {!apiKey && (
          <Form {...form}>
            <form
              className="grid space-y-4"
              onSubmit={form.handleSubmit(() => mutate())}
            >
              <FormField
                control={form.control}
                name="displayName"
                render={({ field }) => (
                  <FormItem className="grid space-y-4">
                    <FormLabel>{t('Name')}</FormLabel>
                    <Input
                      {...field}
                      required
                      placeholder={t('API Key Name')}
                      className="rounded-sm"
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Separator />

              {/* Permissions Section */}
              <div className="space-y-3">
                <div>
                  <Label className="text-sm font-medium">
                    {t('Permissions')}
                  </Label>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t(
                      'Select specific permissions for this key. Leave empty for full access. Pick the narrowest set the integration actually needs — least-privilege limits blast-radius if the key leaks.',
                    )}
                  </p>
                  <div className="flex gap-2 mt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setSelectedPermissions(
                          AVAILABLE_PERMISSIONS.map((p) => p.value),
                        )
                      }
                    >
                      {t('Select all')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedPermissions([])}
                    >
                      {t('Clear')}
                    </Button>
                  </div>
                </div>
                <div className="max-h-[280px] overflow-y-auto space-y-3 rounded-md border p-3">
                  {PERMISSION_GROUPS.map((group) => (
                    <div key={group.heading} className="space-y-1.5">
                      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                        {t(group.heading)}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {group.perms.map((perm) => (
                          <div
                            key={perm.value}
                            className="flex items-center space-x-2"
                          >
                            <Checkbox
                              id={`perm-${perm.value}`}
                              checked={selectedPermissions.includes(perm.value)}
                              onCheckedChange={() =>
                                togglePermission(perm.value)
                              }
                            />
                            <label
                              htmlFor={`perm-${perm.value}`}
                              className="text-xs leading-tight cursor-pointer"
                            >
                              {t(perm.label)}
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <Separator />

              {/* Project Scope Section */}
              <div className="space-y-3">
                <div>
                  <Label className="text-sm font-medium">
                    {t('Project Scope')}
                  </Label>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t(
                      'Restrict this key to specific projects, or allow access to all.',
                    )}
                  </p>
                </div>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="all-projects"
                    checked={allProjects}
                    onCheckedChange={(checked) => {
                      setAllProjects(!!checked);
                      if (checked) {
                        setSelectedProjectIds([]);
                      }
                    }}
                  />
                  <label
                    htmlFor="all-projects"
                    className="text-sm leading-none cursor-pointer"
                  >
                    {t('All Projects')}
                  </label>
                </div>
                {!allProjects && (
                  <div className="max-h-[160px] overflow-y-auto space-y-2 rounded-md border p-3">
                    {projects && projects.length > 0 ? (
                      projects.map((project) => (
                        <div
                          key={project.id}
                          className="flex items-center space-x-2"
                        >
                          <Checkbox
                            id={`proj-${project.id}`}
                            checked={selectedProjectIds.includes(project.id)}
                            onCheckedChange={() => toggleProjectId(project.id)}
                          />
                          <label
                            htmlFor={`proj-${project.id}`}
                            className="text-sm leading-none cursor-pointer"
                          >
                            {project.displayName}
                          </label>
                          {/* Project id, monospace + click-to-copy — the seed/
                              publish flows need it by hand. */}
                          <button
                            type="button"
                            title={t('Click to copy project id')}
                            onClick={() =>
                              navigator.clipboard?.writeText(project.id)
                            }
                            className="ml-auto font-mono text-xs text-muted-foreground hover:text-foreground select-all"
                          >
                            {project.id}
                          </button>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {t('No projects available')}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => setOpen(false)}
                >
                  {t('Cancel')}
                </Button>
                <Button disabled={isPending} loading={isPending}>
                  {t('Save')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
};

import { McpServerStatus } from '@activepieces/shared';
import { t } from 'i18next';

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
} from '@/components/ui/field';
import { LoadingSpinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { authenticationSession } from '@/lib/authentication-session';

import { McpCredentials } from './mcp-credentials';
import { mcpHooks } from './utils/mcp-hooks';

export const McpServerSettings = () => {
  const currentProjectId = authenticationSession.getProjectId();
  const { data: mcpServer, isLoading } = mcpHooks.useMcpServer(
    currentProjectId!,
  );
  const { mutate: updateMcpServer, isPending: isUpdating } =
    mcpHooks.useUpdateMcpServer(currentProjectId!);

  if (isLoading) {
    return (
      <div className="w-full flex items-center justify-center py-20">
        <LoadingSpinner />
      </div>
    );
  }

  const isEnabled = mcpServer?.status === McpServerStatus.ENABLED;

  return (
    <div className="w-full mt-4">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="mcp-access">{t('Enable MCP Access')}</FieldLabel>
          <FieldDescription>
            {t(
              'Allow external clients to call memory tools (remember, recall, forget, update) via the MCP HTTP endpoint.',
            )}
          </FieldDescription>
        </FieldContent>
        <Switch
          id="mcp-access"
          checked={isEnabled}
          onCheckedChange={(checked) =>
            updateMcpServer({
              status: checked ? McpServerStatus.ENABLED : McpServerStatus.DISABLED,
            })
          }
          disabled={isUpdating}
        />
      </Field>
      {mcpServer?.status === McpServerStatus.ENABLED && (
        <div className="mt-8 space-y-8">
          <div>
            <h3 className="font-semibold text-base mb-2">
              {t('Connection Details')}
            </h3>
            <McpCredentials mcpServer={mcpServer} />
          </div>
        </div>
      )}
    </div>
  );
};

McpServerSettings.displayName = 'McpServerSettings';

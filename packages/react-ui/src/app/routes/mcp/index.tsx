import { t } from 'i18next';

import { McpSvg } from '@/assets/img/custom/mcp';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { LoadingSpinner } from '@/components/ui/spinner';
import { authenticationSession } from '@/lib/authentication-session';
import { McpServerStatus } from '@activepieces/shared';

import { McpCredentials } from '../../components/project-settings/mcp-server/mcp-credentials';
import { mcpHooks } from '../../components/project-settings/mcp-server/utils/mcp-hooks';

// Minimal MCP admin page for the memory product. Lets the operator:
//  - View the server status, endpoint URL, and bearer token
//  - Toggle the server on/off
//  - Rotate the token
//
// Piece-tool / built-in-services / industry-pack UIs from the
// internal-app MCP page are gone — there are no piece actions to wire
// in a memory-only product.
export const McpPage = () => {
    const projectId = authenticationSession.getProjectId() ?? '';
    const { data: mcp, isLoading } = mcpHooks.useMcpServer(projectId);
    const updateMcp = mcpHooks.useUpdateMcpServer(projectId);
    const rotateToken = mcpHooks.useRotateMcpToken(projectId);

    if (isLoading || !mcp) {
        return (
            <div className="flex items-center justify-center p-8">
                <LoadingSpinner />
            </div>
        );
    }

    const enabled = mcp.status === McpServerStatus.ENABLED;
    const busy = updateMcp.isPending || rotateToken.isPending;

    return (
        <div className="flex flex-col gap-6 p-6 max-w-4xl">
            <div className="flex items-center gap-4">
                <McpSvg className="h-12 w-12" />
                <div>
                    <h1 className="text-2xl font-semibold">{t('MCP Server')}</h1>
                    <p className="text-sm text-muted-foreground">
                        {t('Expose memory tools (remember, recall, forget, update) to any MCP-compatible client over HTTPS.')}
                    </p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                    <Badge variant={enabled ? 'success' : 'outline'}>
                        {enabled ? t('Enabled') : t('Disabled')}
                    </Badge>
                    <Switch
                        checked={enabled}
                        disabled={busy}
                        onCheckedChange={() =>
                            updateMcp.mutate({
                                status: enabled
                                    ? McpServerStatus.DISABLED
                                    : McpServerStatus.ENABLED,
                            })
                        }
                    />
                </div>
            </div>

            <McpCredentials mcpServer={mcp} />

            <div>
                <Button variant="outline" disabled={busy} onClick={() => rotateToken.mutate()}>
                    {t('Rotate Token')}
                </Button>
            </div>
        </div>
    );
};

export default McpPage;

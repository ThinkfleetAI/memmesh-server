import { t } from 'i18next';
import { Plug, Terminal, Cloud } from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { AdminMemoryShell } from '../shell';

// Connect Claude Code (and other MCP clients) to MemMesh.
//
// Two paths, mirroring docs.memmesh.ai/integrations/claude-code:
//   - LOCAL (open source): build the `memmesh` binary and run
//     `memmesh install` — a stdio MCP server, no API key, local SQLite.
//   - HOSTED (app.memmesh.ai): an HTTP MCP endpoint with a project API
//     key from the API Keys page.

function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="bg-muted rounded-md p-3 text-xs font-mono overflow-x-auto whitespace-pre-wrap">
      {children}
    </pre>
  );
}

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground text-xs font-semibold">
        {n}
      </div>
      <div className="flex-1 space-y-2">
        <p className="text-sm font-medium">{title}</p>
        {children}
      </div>
    </div>
  );
}

export default function MemoryInstallPage() {
  return (
    <AdminMemoryShell>
      <div className="flex items-center gap-2 mb-4">
        <Plug className="size-5" />
        <h2 className="text-lg font-semibold">{t('Connect Claude Code')}</h2>
      </div>

      <Tabs defaultValue="local" className="w-full">
        <TabsList>
          <TabsTrigger value="local" className="gap-1.5">
            <Terminal className="size-3.5" />
            {t('Local (open source)')}
            <Badge variant="default" className="ml-1 text-xs px-1.5">
              {t('No API key')}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="hosted" className="gap-1.5">
            <Cloud className="size-3.5" />
            {t('Hosted')}
            <Badge variant="outline" className="ml-1 text-xs px-1.5">
              {t('API key')}
            </Badge>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="local" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t('Run the open-source engine locally — no API key')}
              </CardTitle>
              <CardDescription>
                {t(
                  'Claude Code launches the memmesh binary as a local stdio MCP server. Memory is stored in a SQLite file on your machine; nothing leaves your device.',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <Step n={1} title={t('Build the memmesh binary')}>
                <p className="text-xs text-muted-foreground">
                  {t('From the open-source repo (Rust 1.78+):')}
                </p>
                <CodeBlock>{`git clone https://github.com/ThinkfleetAI/memmesh
cd memmesh
cargo build --release --bin memmesh
# put ./target/release/memmesh on your PATH`}</CodeBlock>
              </Step>

              <Step n={2} title={t('Wire it into Claude Code')}>
                <CodeBlock>{`memmesh install --tool claude-code`}</CodeBlock>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'This writes a stdio MCP entry under mcpServers in ~/.claude.json (existing servers preserved) and drops the agent skill into ~/.claude/skills/memmesh/:',
                  )}
                </p>
                <CodeBlock>{`{
  "mcpServers": {
    "memmesh": {
      "command": "/path/to/memmesh",
      "args": ["--db", "~/.memmesh/memory.db", "mcp"]
    }
  }
}`}</CodeBlock>
              </Step>

              <Step n={3} title={t('Restart Claude Code & verify')}>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Reload Claude Code, then confirm the memory tools are available:',
                  )}
                </p>
                <CodeBlock>{`memory.save    memory.recall
memory.search  memory.list`}</CodeBlock>
              </Step>

              <Alert>
                <AlertDescription className="text-xs">
                  {t(
                    'Other tools: run memmesh install with --tool cursor, --tool windsurf, or --tool codex. Runs on the Free tier (500-item cap); upgrade to lift it.',
                  )}
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="hosted" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t('Connect to hosted MemMesh — managed, with an API key')}
              </CardTitle>
              <CardDescription>
                {t(
                  'A managed MCP endpoint on app.memmesh.ai — nothing to run locally. Claude Code connects over HTTP with a project API key.',
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <Step n={1} title={t('Create a MeshKey')}>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'On the Mesh Keys page, issue a key. One MeshKey reaches every brain you own, bought, or pinned — the router fans a single search across all of them.',
                  )}
                </p>
              </Step>

              <Step n={2} title={t('Add the MCP server to Claude Code')}>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'Add this entry under mcpServers in ~/.claude.json, then restart Claude Code:',
                  )}
                </p>
                <CodeBlock>{`{
  "mcpServers": {
    "memmesh": {
      "type": "http",
      "url": "https://app.memmesh.ai/api/v1/brains/mcp-server/http",
      "headers": {
        "Authorization": "Bearer YOUR_MESHKEY"
      }
    }
  }
}`}</CodeBlock>
              </Step>

              <Alert>
                <AlertDescription className="text-xs">
                  {t(
                    'The hosted endpoint carries your platform and project automatically from the MeshKey. Web clients (Claude, ChatGPT) use the same URL but sign in with OAuth instead of a key — see the docs for per-client setup. Use the local engine for anything you want to keep on-device.',
                  )}
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </AdminMemoryShell>
  );
}

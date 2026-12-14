import { Permission } from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { FlaskConical, Upload } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LoadingSpinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import {
  adminMemoryApi,
  LearnSessionResult,
  SessionTurn,
} from '@/features/admin-memory/lib/admin-memory-api';
import {
  ADMIN_MEMORY_QUERY_KEY,
  MEMORY_REVIEW_QUERY_KEY,
} from '@/features/admin-memory/lib/admin-memory-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';

/**
 * Learn from a finished work session — the demonstration lane.
 *
 * The sibling of induction, and the difference is where the evidence comes
 * from. Induction is corpus-grounded and retrospective: it clusters many
 * verified traces and generalises. This reads ONE session that just finished,
 * including the corrections a human made during it — and those corrections are
 * the reason this cannot be recovered later. "I told you not to format it like
 * that" is the highest-signal moment in a session and it survives nowhere: by
 * the time a corpus pass runs, only the already-corrected outcome remains.
 *
 * Paste turns as `role: content` lines, one per line. That is deliberately
 * low-tech — the point of this panel is to get real sessions in front of the
 * policy and see what it does with them, not to build a transcript importer
 * before anyone knows whether the output is any good.
 */
const PLACEHOLDER = `user: the QA deploy is serving a stale image
assistant: checking the running digest against the pushed one
user: no, don't restart it — compare the digests first
assistant: compared; the deployment was pinned to an old digest`;

/**
 * Parse `role: content` lines into turns.
 *
 * A line without a recognisable role prefix is treated as a continuation of the
 * previous turn rather than dropped: pasted transcripts wrap, and silently
 * discarding the wrapped half of a correction would remove exactly the signal
 * this panel exists to capture.
 */
function parseTurns(raw: string): SessionTurn[] {
  const turns: SessionTurn[] = [];
  for (const line of raw.split('\n')) {
    const match = /^\s*(user|assistant|system|human|ai)\s*:\s*(.*)$/i.exec(
      line,
    );
    if (match) {
      turns.push({ role: match[1].toLowerCase(), content: match[2] });
      continue;
    }
    if (!line.trim()) continue;
    if (turns.length > 0) {
      turns[turns.length - 1].content += `\n${line}`;
    } else {
      turns.push({ role: 'user', content: line });
    }
  }
  return turns.filter((turn) => turn.content.trim().length > 0);
}

/**
 * The route accepts at most 200 turns (and the service itself only hands the
 * most recent 60 to the model). Enforced here so an over-long paste is a
 * sentence of explanation rather than a 400 from the API.
 */
const MAX_TURNS = 200;

export function LearnSessionPanel({
  projectId,
  brainId,
}: {
  projectId: string;
  brainId?: string;
}) {
  const { checkAccess } = useAuthorization();
  const canManagePolicy = checkAccess(Permission.MANAGE_MEMORY_POLICY);
  const queryClient = useQueryClient();
  const [raw, setRaw] = useState('');
  const [sessionKey, setSessionKey] = useState('');
  const [result, setResult] = useState<LearnSessionResult | null>(null);

  const turns = useMemo(() => parseTurns(raw), [raw]);
  const tooManyTurns = turns.length > MAX_TURNS;
  const canRun = turns.length > 0 && !tooManyTurns && canManagePolicy;

  const run = useMutation({
    mutationFn: (persist: boolean) =>
      adminMemoryApi.learnSession(projectId, {
        turns,
        sessionKey: sessionKey.trim() || undefined,
        ...(brainId ? { brainId } : {}),
        persist,
      }),
    onSuccess: (data, persist) => {
      setResult(data);
      if (persist && data.enabled) {
        queryClient.invalidateQueries({ queryKey: MEMORY_REVIEW_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: ADMIN_MEMORY_QUERY_KEY });
        toast.success(t('{n} drafts created', { n: data.candidates.length }));
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {t('Learn from one conversation')}
        </CardTitle>
        <CardDescription>
          {t(
            'Paste a finished conversation. Any corrections you made in it are the most valuable part — nothing can recover those later.',
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Textarea
          rows={8}
          value={raw}
          placeholder={PLACEHOLDER}
          onChange={(e) => setRaw(e.target.value)}
          className="font-mono text-xs"
        />
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={sessionKey}
            placeholder={t('Session key (optional)')}
            onChange={(e) => setSessionKey(e.target.value)}
            className="max-w-xs"
          />
          <Badge
            variant={tooManyTurns ? 'destructive' : 'outline'}
            className="text-xs"
          >
            {t('{n} messages', { n: turns.length })}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={run.isPending || !canRun}
            onClick={() => run.mutate(false)}
          >
            {run.isPending ? (
              <LoadingSpinner className="mr-2 size-4" />
            ) : (
              <FlaskConical className="mr-2 h-4 w-4" />
            )}
            {t('Preview')}
          </Button>
          <Button
            size="sm"
            disabled={run.isPending || !canRun}
            onClick={() => run.mutate(true)}
          >
            <Upload className="mr-2 h-4 w-4" />
            {t('Create drafts for approval')}
          </Button>
          {!canManagePolicy && (
            <span className="text-xs text-muted-foreground">
              {t('You do not have permission to do this.')}
            </span>
          )}
        </div>

        {tooManyTurns && (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
            {t(
              'That is {n} messages and the limit is {max}. Trim it to where the work actually happened, keeping any corrections.',
              { n: turns.length, max: MAX_TURNS },
            )}
          </p>
        )}

        {run.isError && (
          <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
            {t('That did not work')}: {(run.error as Error).message}
          </p>
        )}

        {result && !result.enabled && (
          // Explicit over silent: an empty result here would otherwise read as
          // "the session held nothing worth learning".
          <p className="rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
            {t(
              'This feature is switched off for this environment, so nothing was read. That is not a verdict on the conversation.',
            )}
          </p>
        )}

        {result?.enabled && (
          <div className="space-y-3">
            <div>
              <div className="mb-1 text-xs font-medium">
                {t('Suggested playbooks')}{' '}
                <Badge variant="outline" className="text-[10px]">
                  {result.candidates.length}
                </Badge>
              </div>
              {result.candidates.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t('Nothing worth keeping was found in this conversation.')}
                </p>
              ) : (
                <div className="space-y-2">
                  {result.candidates.map((c, i) => (
                    <div key={i} className="rounded-md border p-2 text-xs">
                      <Badge variant="default" className="mb-1 text-[10px]">
                        {c.type}
                      </Badge>
                      <pre className="whitespace-pre-wrap font-sans">
                        {c.content}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Rejections are shown as prominently as candidates. A capture
                policy that refuses everything is indistinguishable from a model
                that proposed nothing unless you can see what it refused. */}
            <div>
              <div className="mb-1 text-xs font-medium">
                {t('Skipped, and why')}{' '}
                <Badge variant="outline" className="text-[10px]">
                  {result.rejected.length}
                </Badge>
              </div>
              {result.rejected.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t('Nothing was skipped.')}
                </p>
              ) : (
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {result.rejected.map((r, i) => (
                    <li key={i} className="rounded-md border border-dashed p-2">
                      <span className="font-medium">{r.reason}</span>
                      {r.phrase ? <> — “{r.phrase}”</> : null}
                      {r.content ? (
                        <div className="mt-1 opacity-80">{r.content}</div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

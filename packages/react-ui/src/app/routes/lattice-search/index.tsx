import {
  MemoryItemType,
  MemoryScope,
  MemorySearchResult,
  MemoryStatus,
} from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { Brain, Search, Sparkles } from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { DashboardPageHeader } from '@/app/components/dashboard-page-header';
const PillarSetupBanner = (_props: { pillar: string }) => null;
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LoadingSpinner } from '@/components/ui/spinner';
import { adminMemoryApi } from '@/features/admin-memory/lib/admin-memory-api';
import { authenticationSession } from '@/lib/authentication-session';

/**
 * Lattice memory search console.
 *
 * Operator-facing semantic + keyword search over the project's memory
 * store. Calls the existing /admin/memory/search endpoint (hybrid
 * vector + BM25 inside the api) — this page is a focused UX wrapper,
 * not a new backend surface.
 *
 * Filters: scope (where to look), status (confirmed only by default),
 * type (client-side; backend doesn't filter on type yet so we narrow
 * after the fetch). Results carry a unified `score` blending recency,
 * importance and similarity — that drives ordering server-side. We
 * also surface raw `similarity` so the operator sees how close the
 * vector match was vs the recency uplift.
 */

const TYPE_FILTER_NONE = '__none__';

export function LatticeSearchPage() {
  const projectId = authenticationSession.getProjectId() ?? '';

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<MemoryScope | undefined>(undefined);
  const [status, setStatus] = useState<MemoryStatus>(MemoryStatus.CONFIRMED);
  const [typeFilter, setTypeFilter] = useState<string>(TYPE_FILTER_NONE);
  const [limit, setLimit] = useState<number>(20);

  const searchMutation = useMutation({
    mutationFn: () =>
      adminMemoryApi.search(projectId, {
        query: query.trim(),
        scope,
        status,
        limit,
      }),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (query.trim().length === 0) return;
    searchMutation.mutate();
  };

  const filteredResults: MemorySearchResult[] = useMemo(() => {
    const all = searchMutation.data ?? [];
    if (typeFilter === TYPE_FILTER_NONE) return all;
    return all.filter((r) => r.type === typeFilter);
  }, [searchMutation.data, typeFilter]);

  return (
    <div className="flex-col w-full">
      <PillarSetupBanner pillar="lattice" />
      <DashboardPageHeader
        title={t('Lattice Search')}
        description={t(
          'Hybrid vector + keyword search over your memory store. Find facts, preferences, behavior patterns, and observations across every contact and chat.',
        )}
      />

      <div className="container mx-auto p-4 space-y-4">
        <Card>
          <CardContent className="pt-6">
            <form onSubmit={handleSubmit} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="lattice-search-query" className="flex items-center gap-1.5">
                  <Sparkles className="size-3.5" />
                  {t('Ask anything')}
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="lattice-search-query"
                    placeholder={t(
                      'e.g. customers who buy weekly · gluten-free preferences · churned in March',
                    )}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    autoFocus
                  />
                  <Button
                    type="submit"
                    disabled={query.trim().length === 0 || searchMutation.isPending}
                  >
                    {searchMutation.isPending ? (
                      <LoadingSpinner className="size-4" />
                    ) : (
                      <Search className="size-4" />
                    )}
                    <span className="ml-1.5">{t('Search')}</span>
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <FilterSelect
                  label={t('Scope')}
                  value={scope ?? '__any__'}
                  onValueChange={(v) =>
                    setScope(v === '__any__' ? undefined : (v as MemoryScope))
                  }
                  options={[
                    { value: '__any__', label: t('Any scope') },
                    ...Object.values(MemoryScope).map((s) => ({ value: s, label: s })),
                  ]}
                />
                <FilterSelect
                  label={t('Status')}
                  value={status}
                  onValueChange={(v) => setStatus(v as MemoryStatus)}
                  options={Object.values(MemoryStatus).map((s) => ({
                    value: s,
                    label: s,
                  }))}
                />
                <FilterSelect
                  label={t('Type')}
                  value={typeFilter}
                  onValueChange={setTypeFilter}
                  options={[
                    { value: TYPE_FILTER_NONE, label: t('Any type') },
                    ...Object.values(MemoryItemType).map((tp) => ({
                      value: tp,
                      label: tp,
                    })),
                  ]}
                />
                <FilterSelect
                  label={t('Limit')}
                  value={String(limit)}
                  onValueChange={(v) => setLimit(parseInt(v, 10))}
                  options={[10, 20, 50].map((n) => ({
                    value: String(n),
                    label: String(n),
                  }))}
                />
              </div>
            </form>
          </CardContent>
        </Card>

        <ResultsPanel
          isPending={searchMutation.isPending}
          isError={searchMutation.isError}
          error={searchMutation.error}
          results={filteredResults}
          totalRetrieved={searchMutation.data?.length ?? 0}
          hasSearched={searchMutation.isSuccess || searchMutation.isError}
        />
      </div>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onValueChange,
  options,
}: {
  label: string;
  value: string;
  onValueChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger className="h-9">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ResultsPanel({
  isPending,
  isError,
  error,
  results,
  totalRetrieved,
  hasSearched,
}: {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  results: MemorySearchResult[];
  totalRetrieved: number;
  hasSearched: boolean;
}) {
  if (isPending) {
    return (
      <Card>
        <CardContent className="py-12 flex justify-center">
          <LoadingSpinner />
        </CardContent>
      </Card>
    );
  }
  if (isError) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-destructive text-sm">
          {error instanceof Error ? error.message : t('Search failed')}
        </CardContent>
      </Card>
    );
  }
  if (!hasSearched) {
    return (
      <Card>
        <CardContent className="py-12 flex flex-col items-center gap-2 text-center text-muted-foreground">
          <Brain className="size-8 opacity-50" />
          <div className="text-sm">
            {t('Type a query above to search your project memory.')}
          </div>
        </CardContent>
      </Card>
    );
  }
  if (results.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          {totalRetrieved === 0
            ? t('No matching memories. Try a broader query or relax the filters.')
            : t(
                'No matches at the active type filter — {n} other-type memories were retrieved.',
                { n: totalRetrieved },
              )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="text-xs text-muted-foreground px-1">
        {t('{n} results', { n: results.length })}
        {totalRetrieved !== results.length
          ? ` · ${t('{n} more filtered out', { n: totalRetrieved - results.length })}`
          : ''}
      </div>
      {results.map((r) => (
        <ResultCard key={r.id} result={r} />
      ))}
    </div>
  );
}

function ResultCard({ result }: { result: MemorySearchResult }) {
  const scorePct = Math.round((result.score ?? 0) * 100);
  const simPct = Math.round((result.similarity ?? 0) * 100);
  const body = (
    <CardContent className="py-3 flex flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm flex-1">{result.content}</div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Badge variant="default" className="text-xs">
            {t('score {n}', { n: scorePct })}
          </Badge>
          <Badge variant="outline" className="text-xs">
            {t('sim {n}%', { n: simPct })}
          </Badge>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
        <Badge variant="outline" className="font-mono">
          {result.type}
        </Badge>
        <Badge variant="outline">{result.scope}</Badge>
        <Badge variant="outline">{result.status}</Badge>
        {result.category ? <Badge variant="outline">{result.category}</Badge> : null}
        <span>· {t('importance {n}', { n: result.importance })}</span>
        <span>· {t('confidence {n}%', { n: Math.round(result.confidence * 100) })}</span>
      </div>
    </CardContent>
  );

  if (result.subjectContactId) {
    const href = authenticationSession.appendProjectRoutePrefix(
      `/lattice-contacts/${result.subjectContactId}`,
    );
    return (
      <Link to={href} className="block hover:opacity-95 transition-opacity">
        <Card className="cursor-pointer hover:bg-accent/30">{body}</Card>
      </Link>
    );
  }
  return <Card>{body}</Card>;
}

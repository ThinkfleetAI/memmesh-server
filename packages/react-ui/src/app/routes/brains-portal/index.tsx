import { CatalogBrain } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Brain, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  catalogPriceLabel,
  publicCatalogApi,
} from '@/features/brains/lib/public-catalog-api';

/**
 * The public storefront — browsable with no account.
 *
 * This is the top of the marketplace funnel: a page you can link to, index, and
 * send someone to before they've signed up. Everything here is public by
 * construction (PUBLISHED + PUBLIC only, seller projectId never exposed), so it
 * renders for a logged-out visitor. Buying requires signing in — the CTA says so
 * rather than failing at the API.
 */
export default function BrainsPortalPage() {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['public-catalog', query, domain],
    queryFn: () =>
      publicCatalogApi.list({
        ...(query ? { search: query } : {}),
        ...(domain ? { domain } : {}),
      }),
  });

  const brains = data?.data ?? [];
  const domains = [...new Set(brains.map((b) => b.domain).filter(Boolean))];

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2">
            <Brain className="size-5" />
            <span className="font-semibold">MemMesh Brains</span>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link to="/sign-in">Sign in</Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-12">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight">
            Memory your agents can just use
          </h1>
          <p className="mt-3 text-muted-foreground">
            Every brain below is an MCP server. Point your agent at one,
            authenticate with a MeshKey, and it can search, recall, and predict
            over that brain&apos;s memory — no ingestion, no pipeline, no
            fine-tuning.
          </p>
        </div>

        <form
          className="mt-8 flex max-w-xl gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(input.trim());
          }}
        >
          <Input
            placeholder="Search brains…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <Button type="submit" variant="outline">
            <Search className="mr-1.5 h-3.5 w-3.5" />
            Search
          </Button>
        </form>

        {domains.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            <FilterChip
              label="All"
              active={domain === null}
              onClick={() => setDomain(null)}
            />
            {domains.map((d) => (
              <FilterChip
                key={d}
                label={d as string}
                active={domain === d}
                onClick={() => setDomain(d as string)}
              />
            ))}
          </div>
        )}

        {isLoading && (
          <p className="mt-10 text-sm text-muted-foreground">Loading…</p>
        )}

        {!isLoading && brains.length === 0 && (
          <div className="mt-10 rounded-lg border border-dashed p-12 text-center">
            <p className="text-sm text-muted-foreground">
              {query
                ? `No brains match “${query}”.`
                : 'No brains have been published yet.'}
            </p>
          </div>
        )}

        <div className="mt-8 grid gap-4 md:grid-cols-2">
          {brains.map((brain) => (
            <PortalBrainCard key={brain.id} brain={brain} />
          ))}
        </div>
      </main>
    </div>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        active
          ? 'rounded-full border border-foreground bg-foreground px-3 py-1 text-xs font-medium text-background'
          : 'rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted'
      }
    >
      {label}
    </button>
  );
}

function PortalBrainCard({ brain }: { brain: CatalogBrain }) {
  const coverage = brain.card?.coverage;
  const evaluation = brain.card?.evaluation;

  return (
    <div className="flex flex-col rounded-lg border bg-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium">{brain.name}</span>
            {brain.rightsAttested && (
              <BadgeCheck
                className="size-4 shrink-0 text-green-600"
                aria-label="Rights attested"
              />
            )}
          </div>
          <p className="mt-0.5 font-mono text-xs text-muted-foreground">
            {brain.externalId} · v{brain.version}
            {brain.domain ? ` · ${brain.domain}` : ''}
          </p>
        </div>
        <span
          className={
            brain.paid
              ? 'shrink-0 rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900'
              : 'shrink-0 rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-900'
          }
        >
          {catalogPriceLabel(brain)}
        </span>
      </div>

      {coverage && (
        <p className="mt-3 text-xs text-muted-foreground">
          {coverage.subjects?.toLocaleString()} subjects ·{' '}
          {coverage.facts?.toLocaleString()} facts
          {coverage.freshness ? ` · fresh ${coverage.freshness}` : ''}
        </p>
      )}

      {/* The induced reasoning layer is the moat — advertise it, not just facts. */}
      {coverage?.reasoning?.total ? (
        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
          ✨ Reasoning-enabled · {coverage.reasoning.total.toLocaleString()}{' '}
          procedures / checklists / decompositions
        </span>
      ) : null}

      {evaluation?.score !== undefined && (
        <p className="mt-1 text-xs text-muted-foreground">
          Scores {(evaluation.score * 100).toFixed(0)}% on{' '}
          {evaluation.benchmark}
        </p>
      )}

      {(brain.card?.provenance ?? []).length > 0 && (
        <p className="mt-1 text-xs text-muted-foreground">
          Sources:{' '}
          {brain.card?.provenance
            ?.map((p) => `${p.source} (${p.license})`)
            .join(', ')}
        </p>
      )}

      <div className="mt-4 flex items-center justify-between border-t pt-4">
        <span className="text-xs text-muted-foreground">
          Brain Interface {brain.brainInterface}
        </span>
        {/* Buying needs an account — say so rather than 401-ing at the API. */}
        <Button asChild size="sm">
          <Link to="/sign-in">
            {brain.paid ? 'Sign in to buy' : 'Sign in to use'}
          </Link>
        </Button>
      </div>
    </div>
  );
}

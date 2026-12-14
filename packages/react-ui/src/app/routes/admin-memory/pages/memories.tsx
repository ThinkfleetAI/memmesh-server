import {
  ClawdbotMemoryItem,
  MemoryItemType,
  MemoryScope,
  MemoryStatus,
  Permission,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Check, ChevronLeft, ChevronRight, Copy, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  adminMemoryApi,
  MemoryListParams,
} from '@/features/admin-memory/lib/admin-memory-api';
import { adminMemoryHooks } from '@/features/admin-memory/lib/admin-memory-hooks';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { projectCollectionUtils } from '@/hooks/project-collection';

import {
  MemoryTable,
  ScopeDistribution,
  useMemoryActions,
} from '../index';
import { AdminMemoryShell } from '../shell';

const PAGE_SIZE = 50;
/** Server caps search at 50 (AdminSearchRoute). */
const SEARCH_PAGE_SIZE = 25;

export default function MemoriesPage() {
  const { project } = projectCollectionUtils.useCurrentProject();
  const projectId = project.id;

  const [scopeFilter, setScopeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  // Brain division: default to working memory so a brain's bulk content
  // (managed in the Brains section) doesn't flood this view. 'all' shows both.
  const [brainFilter, setBrainFilter] = useState<string>('working');
  // Knowledge-graph facets. Only memories that have edges are reachable through
  // these, so they stay opt-in slices on top of the full list — never a default.
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [predicateFilter, setPredicateFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(0);
  const [searchPage, setSearchPage] = useState(0);

  // Debounce so every keystroke isn't a semantic-search round trip.
  const [searchQuery, setSearchQuery] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setSearchQuery(searchInput.trim()), 300);
    return () => clearTimeout(id);
  }, [searchInput]);

  const isSearching = searchQuery.length > 0;

  // Any change to what we're looking at resets us to the first page —
  // otherwise you land on page 4 of a result set with two pages and see
  // an empty table.
  useEffect(() => {
    setPage(0);
  }, [scopeFilter, statusFilter, typeFilter, brainFilter, subjectFilter, predicateFilter]);
  useEffect(() => {
    setSearchPage(0);
  }, [searchQuery, scopeFilter, statusFilter, typeFilter]);

  const scope = scopeFilter !== 'all' ? (scopeFilter as MemoryScope) : undefined;
  const status =
    statusFilter !== 'all' ? (statusFilter as MemoryStatus) : undefined;
  const type =
    typeFilter !== 'all' ? (typeFilter as MemoryItemType) : undefined;

  const listParams: MemoryListParams = {
    ...(scope ? { scope } : {}),
    ...(status ? { status } : {}),
    ...(type ? { type } : {}),
    ...(brainFilter === 'working' ? { workingMemoryOnly: true } : {}),
    ...(subjectFilter !== 'all' ? { subjectId: subjectFilter } : {}),
    ...(predicateFilter !== 'all' ? { predicate: predicateFilter } : {}),
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE,
  };

  const { data: facets } = adminMemoryHooks.useFacets(projectId);
  const isFaceted = subjectFilter !== 'all' || predicateFilter !== 'all';

  const { data: memories = [], isLoading } = adminMemoryHooks.useList(
    projectId,
    listParams,
  );

  // Real server-side semantic search. This used to be a substring filter over
  // whichever 50 rows happened to be on screen, so anything older was simply
  // unfindable from the UI.
  const { data: searchResults = [], isLoading: isSearchLoading } =
    adminMemoryHooks.useSearch(projectId, {
      query: searchQuery,
      ...(scope ? { scope } : {}),
      ...(status ? { status } : {}),
      limit: SEARCH_PAGE_SIZE,
      offset: searchPage * SEARCH_PAGE_SIZE,
    });

  const {
    handleConfirm,
    handleReject,
    handleDelete,
    handleEdit,
    handlePromote,
    handleCreate,
    dialogs,
  } = useMemoryActions(projectId);
  const { checkAccess } = useAuthorization();
  const canManagePolicy = checkAccess(Permission.MANAGE_MEMORY_POLICY);

  // The list endpoint returns a bare array with no total, so "is there a next
  // page" is inferred the only way it can be: a full page probably has more
  // behind it, a short one is the end.
  const hasNextPage = memories.length === PAGE_SIZE;
  const hasNextSearchPage = searchResults.length === SEARCH_PAGE_SIZE;

  return (
    <AdminMemoryShell>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">{t('All Memories')}</h2>
        <Button size="sm" onClick={handleCreate}>
          <Plus className="size-4 mr-1" />
          {t('Add Memory')}
        </Button>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            placeholder={t('Search all memories...')}
            className="pl-9"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <Select value={brainFilter} onValueChange={setBrainFilter}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder={t('Memory')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="working">{t('Working memory')}</SelectItem>
            <SelectItem value="all">{t('Include brain content')}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={scopeFilter} onValueChange={setScopeFilter}>
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder={t('Scope')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('All Scopes')}</SelectItem>
            {Object.values(MemoryScope).map((s) => (
              <SelectItem key={s} value={s}>
                <span className="capitalize">{s}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder={t('Status')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('All Status')}</SelectItem>
            {Object.values(MemoryStatus).map((s) => (
              <SelectItem key={s} value={s}>
                <span className="capitalize">{s}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-[150px]">
            <SelectValue placeholder={t('Type')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('All Types')}</SelectItem>
            {Object.values(MemoryItemType).map((tp) => (
              <SelectItem key={tp} value={tp}>
                <span className="capitalize">{tp.replace(/_/g, ' ')}</span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Knowledge-graph facets. Rendered only when the graph actually has
            edges — empty pickers would read as "no subjects exist" rather than
            "extraction hasn't run here". */}
        {!!facets?.subjects.length && (
          <Select value={subjectFilter} onValueChange={setSubjectFilter}>
            <SelectTrigger className="w-[190px]">
              <SelectValue placeholder={t('Subject')} />
            </SelectTrigger>
            <SelectContent className="max-h-80">
              <SelectItem value="all">{t('All Subjects')}</SelectItem>
              {facets.subjects.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}{' '}
                  <span className="text-muted-foreground">({s.memories})</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {!!facets?.predicates.length && (
          <Select value={predicateFilter} onValueChange={setPredicateFilter}>
            <SelectTrigger className="w-[190px]">
              <SelectValue placeholder={t('Predicate')} />
            </SelectTrigger>
            <SelectContent className="max-h-80">
              <SelectItem value="all">{t('All Predicates')}</SelectItem>
              {facets.predicates.map((p) => (
                <SelectItem key={p.predicate} value={p.predicate}>
                  <span className="capitalize">
                    {p.predicate.replace(/_/g, ' ')}
                  </span>{' '}
                  <span className="text-muted-foreground">({p.memories})</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Facets only reach memories that have KG edges. Saying so prevents
          reading a short filtered list as "that's all there is". */}
      {isFaceted && facets && (
        <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            {t(
              'Filtering by knowledge graph — covers {n} of this project’s memories that have extracted relationships.',
              { n: facets.memoriesWithEdges },
            )}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="h-6 px-2 text-xs"
            onClick={() => {
              setSubjectFilter('all');
              setPredicateFilter('all');
            }}
          >
            {t('Clear')}
          </Button>
        </div>
      )}

      {isSearching ? (
        <>
          <SearchResults
            projectId={projectId}
            results={searchResults}
            isLoading={isSearchLoading}
            onEdit={handleEdit}
          />
          <Pager
            page={searchPage}
            pageSize={SEARCH_PAGE_SIZE}
            count={searchResults.length}
            hasNext={hasNextSearchPage}
            onPrev={() => setSearchPage((p) => Math.max(0, p - 1))}
            onNext={() => setSearchPage((p) => p + 1)}
          />
        </>
      ) : (
        <>
          <ScopeDistribution projectId={projectId} />

          <MemoryTable
            memories={memories}
            isLoading={isLoading}
            onEdit={handleEdit}
            onConfirm={handleConfirm}
            onReject={handleReject}
            onPromote={handlePromote}
            onDelete={handleDelete}
            canManagePolicy={canManagePolicy}
          />
          <Pager
            page={page}
            pageSize={PAGE_SIZE}
            count={memories.length}
            hasNext={hasNextPage}
            onPrev={() => setPage((p) => Math.max(0, p - 1))}
            onNext={() => setPage((p) => p + 1)}
          />
        </>
      )}

      {dialogs}
    </AdminMemoryShell>
  );
}

function Pager({
  page,
  pageSize,
  count,
  hasNext,
  onPrev,
  onNext,
}: {
  page: number;
  pageSize: number;
  count: number;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}) {
  const first = page * pageSize + 1;
  const last = page * pageSize + count;

  if (page === 0 && !hasNext) {
    return null;
  }

  return (
    <div className="flex items-center justify-between mt-4">
      <span className="text-xs text-muted-foreground">
        {count > 0
          ? t('Showing {first}–{last}', { first, last })
          : t('No more results')}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onPrev}
          disabled={page === 0}
        >
          <ChevronLeft className="size-4 mr-1" />
          {t('Previous')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={onNext}
          disabled={!hasNext}
        >
          {t('Next')}
          <ChevronRight className="size-4 ml-1" />
        </Button>
      </div>
    </div>
  );
}

type SearchRow = {
  id: string;
  content: string;
  type: string;
  scope: MemoryScope;
  status: MemoryStatus;
  similarity: number;
};

/**
 * Search hits render on their own rather than through MemoryTable: the search
 * endpoint returns a ranked projection (no `created` / flag counts), so reusing
 * the full table would mean inventing columns it doesn't return.
 *
 * The Copy button exists because of direct customer feedback — someone trying
 * to send us a specific memory for debugging had no way to get its id out of
 * the UI.
 */
function SearchResults({
  projectId,
  results,
  isLoading,
  onEdit,
}: {
  projectId: string;
  results: SearchRow[];
  isLoading: boolean;
  onEdit: (m: ClawdbotMemoryItem) => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="space-y-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (results.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        <Search className="size-12 mb-4 opacity-50" />
        <p className="text-lg font-medium">{t('No matches')}</p>
        <p className="text-sm">
          {t('Nothing in this project matched that query.')}
        </p>
      </div>
    );
  }

  const copyId = async (id: string) => {
    await navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  // Open resolves the full item first — search returns a projection, and the
  // edit dialog needs the whole row.
  const openFull = async (id: string) => {
    const full = await adminMemoryApi.get(projectId, id);
    onEdit(full);
  };

  return (
    <div className="rounded-md border divide-y">
      {results.map((r) => (
        <div key={r.id} className="flex items-start gap-3 p-3">
          <div className="flex-1 min-w-0">
            <p className="text-sm">{r.content}</p>
            <div className="flex items-center gap-2 mt-1.5 flex-wrap">
              <Badge variant="outline" className="text-xs capitalize">
                {r.type}
              </Badge>
              <Badge variant="outline" className="text-xs capitalize">
                {r.scope}
              </Badge>
              <code className="text-xs text-muted-foreground">{r.id}</code>
              <span className="text-xs text-muted-foreground">
                {t('{pct}% match', {
                  pct: Math.round((r.similarity ?? 0) * 100),
                })}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => copyId(r.id)}
              title={t('Copy memory id')}
            >
              {copiedId === r.id ? (
                <Check className="size-4 text-green-600" />
              ) : (
                <Copy className="size-4" />
              )}
            </Button>
            <Button variant="outline" size="sm" onClick={() => openFull(r.id)}>
              {t('Open')}
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

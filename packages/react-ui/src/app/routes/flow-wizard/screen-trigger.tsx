import { PieceMetadataModelSummary, TriggerStrategy } from '@activepieces/pieces-framework';
import { LocalesEnum, SuggestionType } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { Cog, Globe, MousePointerClick, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { piecesApi } from '@/features/pieces/lib/pieces-api';
import { TriggerCatalogEntry, WizardTrigger } from '@/features/flow-wizard/types';
import { authenticationSession } from '@/lib/authentication-session';

type Props = {
    value: WizardTrigger | null;
    onChange: (next: WizardTrigger) => void;
    onContinue: () => void;
};

/**
 * Screen A — Trigger picker.
 *
 * Three sections:
 *   - "Manually run" (always available, no piece, no connection — the
 *     simplest case to prove the wizard end-to-end).
 *   - "When something happens elsewhere" — every PIECE trigger pulled
 *     live from `piecesHooks.usePieces()`. Filtered by the search box
 *     across both piece display name and trigger display name.
 *   - "On a schedule" — bucketed separately so users looking for "every
 *     Monday" don't have to know the schedule trigger lives in piece-X.
 */
export function ScreenTrigger({ value, onChange, onContinue }: Props) {
    const { i18n } = useTranslation();
    const [search, setSearch] = useState('');

    // Fetch pieces with suggestionType=TRIGGER so each summary comes back
    // with `suggestedTriggers: TriggerBase[]` populated. The plain
    // `usePieces` hook doesn't pass suggestionType through, so its
    // summaries report `triggers: number` (a count) without the
    // actual trigger metadata — which is why an earlier version of
    // this screen showed only the Manual entry.
    const { data: pieces, isLoading } = useQuery<PieceMetadataModelSummary[]>({
        queryKey: ['flow-wizard-trigger-pieces'],
        queryFn: () =>
            piecesApi.list({
                projectId: authenticationSession.getProjectId() ?? undefined,
                suggestionType: SuggestionType.TRIGGER,
                locale: i18n.language as LocalesEnum,
            }),
        staleTime: Infinity,
    });

    const triggers = useMemo<TriggerCatalogEntry[]>(() => {
        const out: TriggerCatalogEntry[] = [];
        // Manual is hard-coded — not a piece.
        out.push({
            id: 'manual',
            label: t('Manually run'),
            description: t('Click a button to fire this flow on demand. Good for testing or one-off blasts.'),
            category: 'manual',
            pieceName: null,
            pieceVersion: null,
            triggerName: null,
            logoUrl: null,
        });
        for (const piece of pieces ?? []) {
            // Skip pieces that don't expose any triggers — the summary's
            // `triggers` field is a count.
            if (!piece.triggers || piece.triggers === 0) continue;
            const suggested = piece.suggestedTriggers ?? [];
            for (const trig of suggested) {
                const isSchedule =
                    trig.type === TriggerStrategy.POLLING &&
                    /schedul|cron|every/i.test(piece.displayName + ' ' + trig.displayName);
                const isWebhook = trig.type === TriggerStrategy.WEBHOOK;
                out.push({
                    id: `${piece.name}::${trig.name}`,
                    label: `${piece.displayName} — ${trig.displayName}`,
                    description: trig.description ?? '',
                    category: isSchedule ? 'schedule' : isWebhook ? 'webhook' : 'piece',
                    pieceName: piece.name,
                    pieceVersion: piece.version,
                    triggerName: trig.name,
                    logoUrl: piece.logoUrl ?? null,
                });
            }
        }
        return out;
    }, [pieces]);

    const filtered = useMemo(() => {
        const needle = search.trim().toLowerCase();
        if (!needle) return triggers;
        return triggers.filter(
            (tr) =>
                tr.label.toLowerCase().includes(needle) ||
                tr.description.toLowerCase().includes(needle),
        );
    }, [triggers, search]);

    const sections: Array<{
        category: TriggerCatalogEntry['category'];
        title: string;
        icon: typeof MousePointerClick;
    }> = [
        { category: 'manual', title: t('Manual'), icon: MousePointerClick },
        { category: 'piece', title: t('When something happens in another tool'), icon: Globe },
        { category: 'schedule', title: t('On a schedule'), icon: Cog },
        { category: 'webhook', title: t('When a webhook fires'), icon: Globe },
    ];

    function onPick(entry: TriggerCatalogEntry) {
        if (entry.category === 'manual') {
            onChange({ kind: 'manual', label: entry.label });
        }
        else {
            onChange({
                kind: 'piece',
                pieceName: entry.pieceName!,
                pieceVersion: entry.pieceVersion!,
                triggerName: entry.triggerName!,
                label: entry.label,
                connectionId: null,
                input: {},
            });
        }
    }

    const selectedId =
        value?.kind === 'manual'
            ? 'manual'
            : value?.kind === 'piece'
                ? `${value.pieceName}::${value.triggerName}`
                : null;

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-lg font-semibold">{t('How should this flow start?')}</h2>
                <p className="text-sm text-muted-foreground">
                    {t('Pick what kicks the flow off. You can change this later in the flow builder.')}
                </p>
            </div>

            <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <Input
                    className="pl-9"
                    placeholder={t('Search triggers — Stripe, HubSpot, Calendly…') ?? ''}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
            </div>

            {isLoading && (
                <div className="text-sm text-muted-foreground">{t('Loading triggers…')}</div>
            )}

            {sections.map((section) => {
                const items = filtered.filter((t) => t.category === section.category);
                if (items.length === 0) return null;
                const Icon = section.icon;
                return (
                    <div key={section.category} className="space-y-2">
                        <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                            <Icon className="size-3.5" />
                            <span>{section.title}</span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {items.slice(0, 60).map((entry) => {
                                const active = selectedId === entry.id;
                                return (
                                    <Card
                                        key={entry.id}
                                        onClick={() => onPick(entry)}
                                        className={`cursor-pointer transition-colors ${
                                            active
                                                ? 'border-primary bg-primary/5'
                                                : 'hover:bg-muted/40'
                                        }`}
                                    >
                                        <CardContent className="py-3 px-3 flex items-start gap-3">
                                            {entry.logoUrl ? (
                                                <img src={entry.logoUrl} alt="" className="size-6 rounded shrink-0 mt-0.5" />
                                            ) : (
                                                <div className="size-6 rounded bg-muted flex items-center justify-center shrink-0 mt-0.5">
                                                    <MousePointerClick className="size-3.5" />
                                                </div>
                                            )}
                                            <div className="min-w-0 flex-1">
                                                <div className="text-sm font-medium truncate">{entry.label}</div>
                                                {entry.description && (
                                                    <div className="text-xs text-muted-foreground line-clamp-2">
                                                        {entry.description}
                                                    </div>
                                                )}
                                            </div>
                                        </CardContent>
                                    </Card>
                                );
                            })}
                        </div>
                    </div>
                );
            })}

            <div className="flex justify-end pt-2">
                <Button disabled={value === null} onClick={onContinue}>
                    {t('Continue')}
                </Button>
            </div>
        </div>
    );
}

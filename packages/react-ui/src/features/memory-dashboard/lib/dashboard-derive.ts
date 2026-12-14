import type { ClawdbotMemoryItem } from '@activepieces/shared';

export type DerivedSubject = {
  kind: string;
  externalId: string;
  /** Display label — falls back to externalId when no friendlier name. */
  label: string;
  /** Total memories scoped to this subject in the loaded window. */
  memoryCount: number;
  /** ISO timestamp of the most recent memory for this subject. */
  lastSeen: string;
  /** Mean importance of the subject's memories. Surfaced as a sort key. */
  avgImportance: number;
};

/**
 * Group raw memory rows into per-subject summaries. v1 dashboard
 * source-of-truth: we don't have a dedicated list-subjects backend
 * yet, so we derive from whatever the memory list returned. Subjects
 * with no chat_identity_id fall under a synthetic kind="system" so
 * un-attributed memories still appear.
 *
 * Output is sorted by `lastSeen` descending — the dashboard wants
 * "who has been active lately" up top.
 */
export function deriveSubjectsFromMemories(
  memories: ClawdbotMemoryItem[],
): DerivedSubject[] {
  const byKey = new Map<string, DerivedSubject & { _importanceSum: number }>();
  for (const m of memories) {
    // Prefer metadata.subject when set (the canonical subject ref
    // the mining pipeline uses) and fall back to chatIdentityId for
    // legacy items. Items with neither group under a synthetic
    // "system:project" subject so they're still discoverable.
    const metaSubject = readMetadataSubject(m.metadata);
    let kind: string;
    let id: string;
    if (metaSubject) {
      kind = metaSubject.kind;
      id = metaSubject.externalId;
    } else if (m.chatIdentityId) {
      kind = 'contact';
      id = m.chatIdentityId;
    } else {
      kind = 'system';
      id = 'project';
    }
    const key = `${kind}:${id}`;
    const existing = byKey.get(key);
    const created = m.created ?? new Date().toISOString();
    const importance = typeof m.importance === 'number' ? m.importance : 5;
    if (existing) {
      existing.memoryCount += 1;
      existing._importanceSum += importance;
      if (created > existing.lastSeen) existing.lastSeen = created;
    } else {
      byKey.set(key, {
        kind,
        externalId: id,
        label: id,
        memoryCount: 1,
        lastSeen: created,
        avgImportance: 0,
        _importanceSum: importance,
      });
    }
  }
  return Array.from(byKey.values())
    .map((s) => {
      const { _importanceSum, ...rest } = s;
      return {
        ...rest,
        avgImportance: _importanceSum / s.memoryCount,
      };
    })
    .sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
}

function readMetadataSubject(
  metadata: unknown,
): { kind: string; externalId: string } | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const subject = (metadata as Record<string, unknown>).subject;
  if (!subject || typeof subject !== 'object') return null;
  const s = subject as Record<string, unknown>;
  const kind = typeof s.kind === 'string' ? s.kind : null;
  const externalId =
    typeof s.externalId === 'string'
      ? s.externalId
      : typeof s.external_id === 'string'
        ? s.external_id
        : null;
  if (!kind || !externalId) return null;
  return { kind, externalId };
}

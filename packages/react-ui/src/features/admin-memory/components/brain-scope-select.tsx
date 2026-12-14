import { t } from 'i18next';
import { Brain as BrainIcon } from 'lucide-react';

import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { brainsHooks } from '@/features/brains/lib/brains-hooks';

/** Sentinel for "the project's own memory, not a brain". */
export const PROJECT_SCOPE = '__project__';

/**
 * Which brain the reasoning layer is being worked on.
 *
 * Method is brain-scoped for the same reason knowledge is: a brain is a domain,
 * and how a job is done in that domain is part of what the brain IS. A DevOps
 * brain that knows your clusters but not how you roll back is half a brain —
 * and when a brain is shared or sold, its procedures are most of what the buyer
 * is actually getting.
 *
 * The engine already scopes traces, induction, and matching by `brainId`;
 * nothing in the console exposed it, so everything landed in project memory
 * regardless of which domain it belonged to.
 */
export function BrainScopeSelect({
  projectId,
  value,
  onChange,
}: {
  projectId: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const { data } = brainsHooks.useList(projectId);
  const brains = data?.data ?? [];

  return (
    <div className="flex items-center gap-2">
      <BrainIcon className="h-4 w-4 text-muted-foreground" />
      <Label className="text-xs text-muted-foreground">{t('Scope')}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-8 w-[260px] text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={PROJECT_SCOPE}>
            {t('Project memory (not a brain)')}
          </SelectItem>
          {brains.map((brain) => (
            <SelectItem key={brain.id} value={brain.id}>
              {brain.name}
              {brain.domain ? ` · ${brain.domain}` : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

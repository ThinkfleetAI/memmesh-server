import { t } from 'i18next';

import { AdminMemoryShell } from '../shell';

import { ChecklistsContent } from './checklists';
import { DecompositionsContent } from './decompositions';
import { ProceduresContent } from './procedures';
import { TracesContent } from './traces';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

/**
 * Reasoning — the brain's how-to layer in one place. Procedures, checklists,
 * and decompositions are three shapes of the same reasoning memory, so they
 * live under one page with tabs instead of three separate nav items. (Tuning
 * is retrieval-weight config, not authored reasoning, so it stays separate.)
 *
 * Traces lead, because they are the INPUT the other three are derived from and
 * the loop reads left to right: capture traces -> induce candidates -> confirm
 * them in the review queue -> they become matchable procedures. That tab also
 * hosts the two ways evidence turns into method (corpus induction, and learning
 * from a single finished session), both of which previously had no UI at all
 * and were reachable only by calling the API directly.
 */
export default function MemoryReasoningPage() {
  return (
    <AdminMemoryShell>
      <Tabs defaultValue="traces" className="w-full">
        <TabsList className="mb-4">
          <TabsTrigger value="traces">{t('Build playbooks')}</TabsTrigger>
          <TabsTrigger value="procedures">{t('Your playbooks')}</TabsTrigger>
          <TabsTrigger value="checklists">{t('Checklists')}</TabsTrigger>
          <TabsTrigger value="decompositions">
            {t('Question breakdowns')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="traces">
          <TracesContent />
        </TabsContent>
        <TabsContent value="procedures">
          <ProceduresContent />
        </TabsContent>
        <TabsContent value="checklists">
          <ChecklistsContent />
        </TabsContent>
        <TabsContent value="decompositions">
          <DecompositionsContent />
        </TabsContent>
      </Tabs>
    </AdminMemoryShell>
  );
}

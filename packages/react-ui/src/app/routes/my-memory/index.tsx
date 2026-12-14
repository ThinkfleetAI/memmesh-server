import { useParams } from 'react-router-dom';

import { MyMemoryPanel } from '@/features/my-memory/components/my-memory-panel';

/**
 * "My memory" — the end-user counterpart to the operator console.
 *
 * Thin on purpose: the panel is self-contained so it can be lifted out of
 * this app and embedded in an integrator's product without dragging the
 * console's layout with it. Everything real lives in MyMemoryPanel.
 */
export default function MyMemoryPage() {
  const { projectId } = useParams<{ projectId: string }>();
  if (!projectId) return null;

  return (
    <div className="container mx-auto py-6 px-4 max-w-3xl">
      <MyMemoryPanel projectId={projectId} />
    </div>
  );
}

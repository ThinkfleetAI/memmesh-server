/**
 * Device-frame shells used by editor preview surfaces (message-templates,
 * landing-pages, etc.). CSS-only — no images, no iframes — so the preview
 * stays React-renderable inline and theme-aware.
 *
 * Originally lifted from features/message-templates/components/live-preview
 * so landing-page editor and message-template editor can share the same
 * recognizable mobile chrome.
 */
import { Monitor, Smartphone, Tablet } from 'lucide-react';
import { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type DeviceKind = 'mobile' | 'tablet' | 'desktop';

// ─── Phone shell ──────────────────────────────────────────────────────

export function PhoneShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('relative mx-auto w-[300px]', className)}>
      <div className="absolute left-[-3px] top-20 w-[3px] h-8 rounded-l bg-neutral-700" aria-hidden />
      <div className="absolute left-[-3px] top-32 w-[3px] h-14 rounded-l bg-neutral-700" aria-hidden />
      <div className="absolute left-[-3px] top-48 w-[3px] h-14 rounded-l bg-neutral-700" aria-hidden />
      <div className="absolute right-[-3px] top-28 w-[3px] h-20 rounded-r bg-neutral-700" aria-hidden />
      <div className="relative rounded-[2.75rem] bg-neutral-900 p-[4px] shadow-2xl ring-1 ring-neutral-700/50">
        <div className="relative rounded-[2.55rem] bg-black p-[2px] overflow-hidden">
          <div
            className="relative rounded-[2.45rem] bg-neutral-100 dark:bg-neutral-950 overflow-hidden"
            style={{ aspectRatio: '9 / 19.5' }}
          >
            <div className="absolute top-2 left-1/2 -translate-x-1/2 w-24 h-6 rounded-full bg-black z-20" aria-hidden />
            <div className="relative z-10 flex items-center justify-between px-6 pt-3 pb-1 text-[10px] font-semibold text-neutral-900 dark:text-neutral-100">
              <span>9:41</span>
              <span className="flex items-center gap-1">
                <span className="flex items-end gap-px h-2.5">
                  <span className="w-[2px] h-1 bg-current rounded-sm" />
                  <span className="w-[2px] h-1.5 bg-current rounded-sm" />
                  <span className="w-[2px] h-2 bg-current rounded-sm" />
                  <span className="w-[2px] h-2.5 bg-current rounded-sm" />
                </span>
                <svg viewBox="0 0 16 12" className="w-3 h-2.5 fill-current">
                  <path d="M8 11.5l2-2.5-2-1-2 1 2 2.5zm0-5.2a5 5 0 0 1 3.5 1.4l1.2-1.4A7 7 0 0 0 8 4.5a7 7 0 0 0-4.7 1.8l1.2 1.4A5 5 0 0 1 8 6.3zm0-3.8a9 9 0 0 1 6.3 2.5L15.5 3.6A11 11 0 0 0 8 .5 11 11 0 0 0 .5 3.6l1.2 1.4A9 9 0 0 1 8 2.5z" />
                </svg>
                <span className="relative inline-block w-5 h-2.5 rounded-[2px] border border-current">
                  <span className="absolute inset-px bg-current rounded-[1px]" style={{ width: '80%' }} />
                  <span className="absolute -right-[2px] top-[3px] w-px h-1 bg-current" />
                </span>
              </span>
            </div>
            <div className="absolute inset-0 pt-7 pb-6 overflow-y-auto device-scroll">
              <div className="px-1 pb-2 flex flex-col gap-2 min-h-full">{children}</div>
            </div>
            <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-[90px] h-[3px] rounded-full bg-neutral-400 dark:bg-neutral-600 z-30" aria-hidden />
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Tablet shell ─────────────────────────────────────────────────────

export function TabletShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('relative mx-auto w-[520px] max-w-full', className)}>
      <div className="relative rounded-[1.6rem] bg-neutral-900 p-[5px] shadow-2xl ring-1 ring-neutral-700/50">
        <div className="relative rounded-[1.45rem] bg-black p-[3px] overflow-hidden">
          <div
            className="relative rounded-[1.35rem] bg-neutral-100 dark:bg-neutral-950 overflow-hidden"
            style={{ aspectRatio: '4 / 5.5' }}
          >
            {/* Front-facing camera */}
            <div className="absolute top-2 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-neutral-700 z-20" aria-hidden />
            <div className="absolute inset-0 pt-5 pb-4 overflow-y-auto device-scroll">
              <div className="px-2 flex flex-col gap-2 min-h-full">{children}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Desktop shell ────────────────────────────────────────────────────

export function DesktopShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('relative mx-auto w-full max-w-[920px]', className)}>
      {/* Browser chrome */}
      <div className="rounded-t-xl bg-neutral-900 border border-neutral-800 px-3 py-2 flex items-center gap-2">
        <div className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-rose-500" aria-hidden />
          <span className="size-2.5 rounded-full bg-amber-500" aria-hidden />
          <span className="size-2.5 rounded-full bg-emerald-500" aria-hidden />
        </div>
        <div className="flex-1 mx-auto max-w-[420px] bg-neutral-800 text-neutral-300 text-[10px] rounded-md px-3 py-1 truncate">
          growth.thinkfleet.ai/p/your-page
        </div>
        <div className="w-12" />
      </div>
      {/* Content */}
      <div className="rounded-b-xl border border-neutral-200 dark:border-neutral-800 border-t-0 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="overflow-y-auto device-scroll" style={{ maxHeight: '70vh' }}>
          {children}
        </div>
      </div>
    </div>
  );
}

// ─── Device-kind toggle ───────────────────────────────────────────────

export function DeviceToggle({
  value,
  onChange,
  available = ['mobile', 'tablet', 'desktop'],
  className,
}: {
  value: DeviceKind;
  onChange: (k: DeviceKind) => void;
  available?: DeviceKind[];
  className?: string;
}) {
  const buttons: { kind: DeviceKind; icon: typeof Smartphone; label: string }[] = [
    { kind: 'mobile', icon: Smartphone, label: 'Mobile' },
    { kind: 'tablet', icon: Tablet, label: 'Tablet' },
    { kind: 'desktop', icon: Monitor, label: 'Desktop' },
  ];
  return (
    <div className={cn('flex gap-1 items-center rounded-md border p-0.5 bg-muted/40', className)}>
      {buttons
        .filter((b) => available.includes(b.kind))
        .map(({ kind, icon: Icon, label }) => (
          <Button
            key={kind}
            type="button"
            variant={value === kind ? 'secondary' : 'ghost'}
            size="sm"
            className="h-7 px-2"
            onClick={() => onChange(kind)}
          >
            <Icon className="h-3.5 w-3.5 mr-1" />
            <span className="text-xs">{label}</span>
          </Button>
        ))}
    </div>
  );
}

// ─── Generic helper: pick a shell by kind ─────────────────────────────

export function DeviceShell({
  kind,
  children,
  className,
}: {
  kind: DeviceKind;
  children: ReactNode;
  className?: string;
}) {
  switch (kind) {
    case 'mobile':
      return <PhoneShell className={className}>{children}</PhoneShell>;
    case 'tablet':
      return <TabletShell className={className}>{children}</TabletShell>;
    case 'desktop':
      return <DesktopShell className={className}>{children}</DesktopShell>;
  }
}

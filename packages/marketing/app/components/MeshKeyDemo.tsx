"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MESHKEY_DEMO } from "@/lib/content";

/**
 * The homepage centerpiece — an interactive MeshKey that types out a
 * side-by-side chat: a stateless assistant on the left, MemMesh on the right.
 * The right panel ends with the kicker a pure recall layer can't match: a
 * calibrated prediction.
 *
 * Self-contained: pure React state + a typewriter driven by an interval. No
 * animation library. Honors prefers-reduced-motion (renders full text at once)
 * and only starts once scrolled into view.
 */

const CHAR_MS = 14; // per-character typing speed
const LINE_GAP = 260; // pause between lines
const PANEL_GAP = 500; // pause before the right panel starts

type Phase = "idle" | "left" | "right" | "prediction" | "done";

export function MeshKeyDemo() {
  const [active, setActive] = useState(MESHKEY_DEMO.tabs[0]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [leftText, setLeftText] = useState<string[]>([]);
  const [rightText, setRightText] = useState<string[]>([]);
  const [showPrediction, setShowPrediction] = useState(false);
  const [runId, setRunId] = useState(0); // bump to replay
  const rootRef = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  const reduced = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    []
  );

  // Start once scrolled into view.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.35 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  // The typing engine. Re-runs on replay (runId) once seen.
  useEffect(() => {
    if (!seen) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const wait = (ms: number) => new Promise<void>((r) => timers.push(setTimeout(r, ms)));

    // reset
    setLeftText(MESHKEY_DEMO.without.lines.map(() => ""));
    setRightText(MESHKEY_DEMO.with.lines.map(() => ""));
    setShowPrediction(false);

    if (reduced) {
      setLeftText([...MESHKEY_DEMO.without.lines]);
      setRightText([...MESHKEY_DEMO.with.lines]);
      setShowPrediction(true);
      setPhase("done");
      return () => {};
    }

    const typeLine = async (
      line: string,
      i: number,
      setter: React.Dispatch<React.SetStateAction<string[]>>
    ) => {
      for (let c = 1; c <= line.length; c++) {
        if (cancelled) return;
        await wait(CHAR_MS);
        setter((prev) => {
          const next = [...prev];
          next[i] = line.slice(0, c);
          return next;
        });
      }
    };

    (async () => {
      setPhase("left");
      for (let i = 0; i < MESHKEY_DEMO.without.lines.length; i++) {
        await typeLine(MESHKEY_DEMO.without.lines[i], i, setLeftText);
        await wait(LINE_GAP);
      }
      if (cancelled) return;
      await wait(PANEL_GAP);
      setPhase("right");
      for (let i = 0; i < MESHKEY_DEMO.with.lines.length; i++) {
        await typeLine(MESHKEY_DEMO.with.lines[i], i, setRightText);
        await wait(LINE_GAP);
      }
      if (cancelled) return;
      setPhase("prediction");
      await wait(LINE_GAP);
      setShowPrediction(true);
      setPhase("done");
    })();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [seen, runId, reduced]);

  const pred = MESHKEY_DEMO.with.prediction;

  return (
    <section id="demo" className="border-b border-ink/10 bg-paper-100">
      <div className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="measure">
          <p className="eyebrow text-ink/45">Live demo</p>
          <h2 className="display-lg mt-5 text-ink">
            Same question. One remembers — and predicts.
          </h2>
          <p className="mt-5 text-lg leading-relaxed text-ink/60">
            A stateless assistant starts from zero every time. Your MemMesh
            MeshKey recalls what matters — and tells you what&rsquo;s next.
          </p>
        </div>

        <div
          ref={rootRef}
          className="mt-12 overflow-hidden rounded-2xl border border-ink/10 bg-paper-50 shadow-sm"
        >
          {/* MeshKey header */}
          <div className="flex flex-col gap-6 border-b border-ink/10 p-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-ink text-sm font-semibold text-paper">
                M
              </div>
              <div>
                <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
                  {MESHKEY_DEMO.owner}
                </h3>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {MESHKEY_DEMO.badges.map((b) => (
                    <span
                      key={b}
                      className="rounded border border-ink/15 px-1.5 py-0.5 font-mono text-[10px] tracking-wider text-ink/55"
                    >
                      {b}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Stat tiles */}
            <div className="grid grid-cols-4 gap-2 sm:max-w-md">
              {MESHKEY_DEMO.stats.map((s) => (
                <div
                  key={s.label}
                  className="rounded-md border border-dashed border-brand-300/60 px-2 py-1.5 text-center"
                >
                  <div className="font-display text-sm font-semibold text-ink">
                    {s.value}
                  </div>
                  <div className="font-mono text-[9px] uppercase tracking-wider text-ink/40">
                    {s.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Tabs */}
          <div className="flex gap-1 overflow-x-auto border-b border-ink/10 px-4 py-2">
            {MESHKEY_DEMO.tabs.map((t) => (
              <button
                key={t}
                onClick={() => setActive(t)}
                className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors ${
                  active === t
                    ? "bg-brand-500 font-medium text-white"
                    : "text-ink/55 hover:bg-ink/[0.04] hover:text-ink"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {active === "My Memory" ? (
            <>
              {/* Prompt row */}
              <div className="flex items-center justify-between gap-4 px-6 py-4">
                <span className="rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white">
                  {MESHKEY_DEMO.prompt}
                </span>
                {phase === "done" && (
                  <button
                    onClick={() => setRunId((n) => n + 1)}
                    className="font-mono text-xs text-ink/45 underline decoration-ink/20 underline-offset-4 hover:text-ink"
                  >
                    ↻ replay
                  </button>
                )}
              </div>

              {/* Two-panel chat */}
              <div className="grid divide-y divide-ink/10 border-t border-ink/10 md:grid-cols-2 md:divide-x md:divide-y-0">
                {/* Left: stateless */}
                <ChatPanel
                  label={MESHKEY_DEMO.without.label}
                  sub={MESHKEY_DEMO.without.sub}
                  badge="AI"
                  dim
                >
                  {leftText.map((line, i) =>
                    line ? (
                      <Bubble key={i}>
                        {line}
                        {phase === "left" &&
                          i === leftText.filter(Boolean).length - 1 && <Cursor />}
                      </Bubble>
                    ) : null
                  )}
                </ChatPanel>

                {/* Right: MemMesh */}
                <ChatPanel
                  label={MESHKEY_DEMO.with.label}
                  sub={MESHKEY_DEMO.with.sub}
                  badge="MM"
                >
                  {rightText.map((line, i) =>
                    line ? (
                      <Bubble key={i} accent>
                        {line}
                        {phase === "right" &&
                          i === rightText.filter(Boolean).length - 1 && <Cursor />}
                      </Bubble>
                    ) : null
                  )}

                  {showPrediction && <PredictionChip pred={pred} />}
                </ChatPanel>
              </div>
            </>
          ) : (
            <TabPanel name={active} />
          )}
        </div>
      </div>
    </section>
  );
}

function PredictionChip({
  pred,
}: {
  pred: (typeof MESHKEY_DEMO)["with"]["prediction"];
}) {
  return (
    <div className="mt-1 animate-[fadeUp_0.5s_ease-out] rounded-lg border border-brand-300 bg-brand-50 p-3">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-brand-600">
          Prediction
        </span>
        <span className="h-1 w-1 rounded-full bg-brand-400" />
        <span className="font-mono text-xs text-ink/60">
          {Math.round(pred.confidence * 100)}% confidence
        </span>
      </div>
      <p className="mt-1.5 font-mono text-sm text-ink">
        {pred.target} ={" "}
        <span className="font-semibold text-brand-600">{pred.value}</span>
      </p>
      <p className="mt-2 text-xs italic leading-relaxed text-ink/55">
        {pred.note}
      </p>
    </div>
  );
}

// Content for every tab other than "My Memory" — so the tabs actually do
// something. Data lives in MESHKEY_DEMO.panels (single source of truth).
function TabPanel({ name }: { name: string }) {
  const panel = (MESHKEY_DEMO.panels as Record<string, any>)[name];
  if (!panel) return null;
  return (
    <div className="animate-[fadeUp_0.4s_ease-out] border-t border-ink/10 px-6 py-8">
      <h3 className="font-display text-lg font-semibold tracking-tight text-ink">
        {panel.title}
      </h3>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink/60">
        {panel.body}
      </p>

      {panel.stats && (
        <div className="mt-5 flex flex-wrap gap-2">
          {panel.stats.map((s: { value: string; label: string }) => (
            <div
              key={s.label}
              className="rounded-md border border-dashed border-brand-300/60 px-3 py-1.5 text-center"
            >
              <div className="font-display text-sm font-semibold text-ink">
                {s.value}
              </div>
              <div className="font-mono text-[9px] uppercase tracking-wider text-ink/40">
                {s.label}
              </div>
            </div>
          ))}
        </div>
      )}

      {panel.points && (
        <ul className="mt-5 space-y-2">
          {panel.points.map((p: string) => (
            <li
              key={p}
              className="flex gap-3 text-sm leading-relaxed text-ink/70"
            >
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-400" />
              <span>{p}</span>
            </li>
          ))}
        </ul>
      )}

      {panel.prediction && (
        <div className="mt-5 max-w-sm">
          <PredictionChip pred={MESHKEY_DEMO.with.prediction} />
        </div>
      )}
    </div>
  );
}

function ChatPanel({
  label,
  sub,
  badge,
  dim = false,
  children,
}: {
  label: string;
  sub: string;
  badge: string;
  dim?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={dim ? "bg-paper-100/40" : ""}>
      <div className="flex items-center gap-3 border-b border-ink/10 px-5 py-3">
        <div className="flex h-6 w-6 items-center justify-center rounded bg-ink font-mono text-[10px] font-semibold text-paper">
          {badge}
        </div>
        <div>
          <div className="text-sm font-medium text-ink">{label}</div>
          <div className="font-mono text-[10px] text-ink/40">{sub}</div>
        </div>
      </div>
      <div className="flex min-h-[240px] flex-col gap-2 p-5">{children}</div>
    </div>
  );
}

function Bubble({
  children,
  accent = false,
}: {
  children: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div
      className={`rounded-lg px-3 py-2 text-sm leading-relaxed ${
        accent ? "bg-brand-50 text-ink" : "bg-ink/[0.04] text-ink/70"
      }`}
    >
      {children}
    </div>
  );
}

function Cursor() {
  return (
    <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-[blink_1s_step-end_infinite] bg-brand-500 align-middle" />
  );
}

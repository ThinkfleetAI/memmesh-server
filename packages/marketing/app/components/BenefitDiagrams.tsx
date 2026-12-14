/**
 * Three small hand-authored line diagrams, one per benefit. Hairline ink
 * strokes on paper with a single brand accent each — they read as technical
 * sketches, not icons in colored circles.
 */

const STROKE = "rgba(11,10,18,0.7)";
const FAINT = "rgba(11,10,18,0.18)";
const BRAND = "#3E75BA";
const MONO = "var(--font-mono)";

/** Recall that compounds: many raw observations distilled to a few kept facts. */
export function CompressDiagram({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 200" fill="none" role="img" aria-label="Many observations distilled into a few kept memories." className={className}>
      <text x="8" y="22" fill="rgba(11,10,18,0.4)" fontSize="10" fontFamily={MONO} letterSpacing="0.1em">OBSERVATIONS</text>
      <text x="212" y="22" fill="rgba(11,10,18,0.4)" fontSize="10" fontFamily={MONO} letterSpacing="0.1em">KEPT</text>
      {/* raw stream on the left */}
      <g stroke={FAINT} strokeWidth="1.25">
        {[44, 64, 84, 104, 124, 144, 164].map((y) => (
          <line key={y} x1="10" y1={y} x2="96" y2={y} />
        ))}
      </g>
      {/* funnel edges */}
      <g stroke={STROKE} strokeWidth="1.25">
        <path d="M104 70 L196 96" />
        <path d="M104 104 L196 104" />
        <path d="M104 138 L196 112" />
      </g>
      {/* kept memories */}
      <g>
        <rect x="206" y="88" width="74" height="14" rx="3" fill="none" stroke={BRAND} strokeWidth="1.5" />
        <rect x="206" y="106" width="74" height="14" rx="3" fill="none" stroke={STROKE} strokeWidth="1.25" />
      </g>
    </svg>
  );
}

/** Foresight: a calibrated forecast curve with a confidence band. */
export function ForesightDiagram({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 200" fill="none" role="img" aria-label="A history of events extends into a calibrated forecast with a confidence band." className={className}>
      <line x1="20" y1="170" x2="288" y2="170" stroke={FAINT} strokeWidth="1" />
      <line x1="20" y1="22" x2="20" y2="170" stroke={FAINT} strokeWidth="1" />
      <line x1="184" y1="22" x2="184" y2="170" stroke={FAINT} strokeWidth="1" strokeDasharray="2 5" />
      <text x="192" y="34" fill="rgba(11,10,18,0.4)" fontSize="10" fontFamily={MONO} letterSpacing="0.1em">NEXT</text>
      {/* observed history */}
      <path d="M28 140 L70 120 L112 128 L150 96 L184 104" stroke={STROKE} strokeWidth="1.5" fill="none" />
      {/* confidence band */}
      <path d="M184 104 L268 64 L268 116 L184 104 Z" fill={BRAND} opacity="0.1" />
      {/* forecast line */}
      <path d="M184 104 L268 90" stroke={BRAND} strokeWidth="1.75" fill="none" />
      {/* points */}
      {[[70, 120], [150, 96], [184, 104]].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="3" fill="#FBFBF9" stroke={STROKE} strokeWidth="1.25" />
      ))}
      <circle cx="268" cy="90" r="4.5" fill={BRAND} />
      <text x="244" y="80" fill="rgba(11,10,18,0.5)" fontSize="10" fontFamily={MONO}>0.80</text>
    </svg>
  );
}

/** Governed by scope: nested scopes with provenance on a claim. */
export function ScopeDiagram({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 300 200" fill="none" role="img" aria-label="Nested user, team, and org scopes, each claim carrying provenance." className={className}>
      <rect x="14" y="20" width="272" height="160" rx="8" fill="none" stroke={FAINT} strokeWidth="1.25" />
      <rect x="34" y="44" width="232" height="120" rx="7" fill="none" stroke={FAINT} strokeWidth="1.25" />
      <rect x="54" y="68" width="192" height="80" rx="6" fill="none" stroke={STROKE} strokeWidth="1.25" />
      <text x="22" y="36" fill="rgba(11,10,18,0.45)" fontSize="10" fontFamily={MONO} letterSpacing="0.08em">org</text>
      <text x="42" y="60" fill="rgba(11,10,18,0.45)" fontSize="10" fontFamily={MONO} letterSpacing="0.08em">team</text>
      <text x="62" y="84" fill="rgba(11,10,18,0.45)" fontSize="10" fontFamily={MONO} letterSpacing="0.08em">user</text>
      {/* a claim with provenance link */}
      <circle cx="110" cy="118" r="5" fill={BRAND} />
      <path d="M115 118 L190 118" stroke={BRAND} strokeWidth="1.25" strokeDasharray="3 4" />
      <circle cx="194" cy="118" r="3.5" fill="none" stroke={STROKE} strokeWidth="1.25" />
      <text x="120" y="110" fill="rgba(11,10,18,0.5)" fontSize="10" fontFamily={MONO}>claim → source</text>
    </svg>
  );
}

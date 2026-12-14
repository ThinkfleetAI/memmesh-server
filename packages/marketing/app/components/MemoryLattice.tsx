/**
 * Custom hand-authored product diagram for the hero.
 *
 * A memory lattice: subject nodes (ink) connected by thin recall edges, with a
 * few highlighted "prediction" nodes (brand purple) projecting forward to the
 * right — the visual claim is "remembers across sessions, forecasts what's
 * next." Hairline strokes on warm paper; deliberately a little asymmetric.
 */
export function MemoryLattice({ className = "" }: { className?: string }) {
  const ink = "rgba(11,10,18,0.78)";
  const edge = "rgba(11,10,18,0.18)";
  const faint = "rgba(11,10,18,0.10)";
  const brand = "#3E75BA";

  return (
    <svg
      viewBox="0 0 520 440"
      fill="none"
      role="img"
      aria-label="A lattice of memory subjects connected by recall edges, with predicted nodes projected forward."
      className={className}
    >
      {/* baseline + forecast axis hairlines */}
      <line x1="20" y1="404" x2="500" y2="404" stroke={faint} strokeWidth="1" />
      <line
        x1="356"
        y1="36"
        x2="356"
        y2="404"
        stroke={faint}
        strokeWidth="1"
        strokeDasharray="2 5"
      />
      <text
        x="364"
        y="50"
        fill="rgba(11,10,18,0.4)"
        fontSize="11"
        fontFamily="var(--font-mono)"
        letterSpacing="0.12em"
      >
        FORECAST
      </text>

      {/* recall edges (drawn first, under the nodes) */}
      <g stroke={edge} strokeWidth="1.25">
        <path d="M70 132 L168 92" />
        <path d="M70 132 L150 220" />
        <path d="M168 92 L262 150" />
        <path d="M150 220 L262 150" />
        <path d="M150 220 L196 312" />
        <path d="M262 150 L300 244" />
        <path d="M196 312 L300 244" />
        <path d="M262 150 L196 312" />
      </g>

      {/* prediction edges — projecting forward, brand accent */}
      <g stroke={brand} strokeWidth="1.5" strokeLinecap="round">
        <path d="M262 150 L406 110" opacity="0.9" />
        <path d="M300 244 L424 196" opacity="0.9" />
        <path d="M300 244 L396 300" opacity="0.7" strokeDasharray="3 4" />
      </g>

      {/* subject nodes (ink, hollow) */}
      <g>
        {[
          [70, 132],
          [168, 92],
          [150, 220],
          [262, 150],
          [196, 312],
          [300, 244],
        ].map(([cx, cy]) => (
          <g key={`${cx}-${cy}`}>
            <circle cx={cx} cy={cy} r="6" fill="#FBFBF9" stroke={ink} strokeWidth="1.5" />
          </g>
        ))}
      </g>

      {/* prediction nodes (brand, filled, with confidence rings) */}
      <g>
        {[
          [406, 110, "0.86"],
          [424, 196, "0.72"],
          [396, 300, "0.41"],
        ].map(([cx, cy, p]) => (
          <g key={`p-${cx}`}>
            <circle
              cx={cx as number}
              cy={cy as number}
              r="11"
              fill="none"
              stroke={brand}
              strokeWidth="1"
              opacity="0.35"
            />
            <circle cx={cx as number} cy={cy as number} r="6" fill={brand} />
            <text
              x={(cx as number) + 16}
              y={(cy as number) + 4}
              fill="rgba(11,10,18,0.55)"
              fontSize="11"
              fontFamily="var(--font-mono)"
            >
              {p}
            </text>
          </g>
        ))}
      </g>

      {/* small labels for two subjects to make it read as a real graph */}
      <text
        x="48"
        y="118"
        fill="rgba(11,10,18,0.4)"
        fontSize="10.5"
        fontFamily="var(--font-mono)"
      >
        subject
      </text>
      <text
        x="248"
        y="135"
        fill="rgba(11,10,18,0.4)"
        fontSize="10.5"
        fontFamily="var(--font-mono)"
      >
        event
      </text>
    </svg>
  );
}

import { SITE } from "@/lib/content";

/**
 * MemMesh AI logo. Renders the real brand lockup from the placed PNG assets.
 *
 *  - `full` (default) — the horizontal lockup (blue mesh glyph + "MemMesh AI"),
 *    sized by height so the nav shows the actual wordmark.
 *  - `glyph` — the square mesh glyph followed by the "MemMesh AI" wordmark in
 *    the display typeface (used in the footer).
 *
 * `invert` switches the wordmark text to white for dark sections (glyph variant
 * only — the full lockup PNG already carries its own coloring).
 */
export function Logo({
  className = "",
  variant = "full",
  invert = false,
}: {
  className?: string;
  variant?: "full" | "glyph";
  invert?: boolean;
}) {
  if (variant === "glyph") {
    return (
      <span
        className={`inline-flex items-center gap-2.5 font-display text-[1.05rem] font-semibold tracking-tight ${className}`}
      >
        <img
          src="/glyph.png"
          alt=""
          aria-hidden="true"
          className="h-7 w-7 shrink-0"
        />
        <span className={invert ? "text-white" : "text-ink"}>MemMesh AI</span>
        <span className="sr-only">{SITE.name}</span>
      </span>
    );
  }

  return (
    <img
      src="/logo.png"
      alt="MemMesh AI"
      className={`h-7 w-auto ${className}`}
    />
  );
}

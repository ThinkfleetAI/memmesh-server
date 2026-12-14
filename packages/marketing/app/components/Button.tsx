import Link from "next/link";

type Variant = "primary" | "secondary" | "ghost";

// Editorial-light button system. Restrained: one solid (purple) action,
// a hairline secondary, and a quiet underlined ghost link.
const styles: Record<Variant, string> = {
  primary:
    "bg-brand-500 text-white hover:bg-brand-600 px-5 py-2.5 rounded-md focus-visible:ring-brand-300",
  secondary:
    "text-ink ring-1 ring-inset ring-ink/15 hover:ring-ink/35 hover:bg-ink/[0.02] px-5 py-2.5 rounded-md focus-visible:ring-brand-300",
  ghost:
    "text-ink/80 hover:text-ink underline decoration-ink/20 decoration-1 underline-offset-[5px] hover:decoration-brand-500 px-1 py-2.5 focus-visible:ring-brand-300",
};

export function Button({
  href,
  children,
  variant = "primary",
  className = "",
  external = false,
}: {
  href: string;
  children: React.ReactNode;
  variant?: Variant;
  className?: string;
  external?: boolean;
}) {
  const cls = `inline-flex items-center justify-center gap-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-paper ${styles[variant]} ${className}`;
  if (external) {
    return (
      <a href={href} className={cls} target="_blank" rel="noreferrer noopener">
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

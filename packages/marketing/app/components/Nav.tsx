"use client";

import { useState } from "react";
import Link from "next/link";
import { Logo } from "./Logo";
import { Button } from "./Button";
import { SITE, NAV, type NavItem } from "@/lib/content";

export function Nav() {
  const [open, setOpen] = useState<string | null>(null); // desktop dropdown
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-ink/10 bg-paper/85 backdrop-blur-md">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" aria-label="MemMesh home" className="shrink-0">
          <Logo />
        </Link>

        {/* Desktop nav */}
        <div
          className="hidden items-center gap-1 md:flex"
          onMouseLeave={() => setOpen(null)}
        >
          {NAV.map((item) => (
            <NavEntry
              key={item.label}
              item={item}
              open={open === item.label}
              onOpen={() => setOpen(item.columns ? item.label : null)}
            />
          ))}
        </div>

        <div className="flex items-center gap-4">
          <Button href={`${SITE.appUrl}/sign-up`} external className="hidden sm:inline-flex">
            Get started
          </Button>
          <button
            className="md:hidden"
            aria-label="Toggle menu"
            onClick={() => setMobileOpen((v) => !v)}
          >
            <span className="block text-ink">{mobileOpen ? "✕" : "☰"}</span>
          </button>
        </div>
      </nav>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="border-t border-ink/10 bg-paper px-6 py-4 md:hidden">
          {NAV.map((item) => (
            <div key={item.label} className="border-b border-ink/5 py-3 last:border-0">
              {item.href ? (
                <MobileLink item={item} onNav={() => setMobileOpen(false)} />
              ) : (
                <div>
                  <div className="eyebrow text-ink/45">{item.label}</div>
                  <div className="mt-2 space-y-2">
                    {item.columns?.flatMap((c) => c.links).map((l) =>
                      l.external ? (
                        <a
                          key={l.href}
                          href={l.href}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="block text-sm text-ink/70 hover:text-ink"
                        >
                          {l.label}
                        </a>
                      ) : (
                        <Link
                          key={l.href}
                          href={l.href}
                          onClick={() => setMobileOpen(false)}
                          className="block text-sm text-ink/70 hover:text-ink"
                        >
                          {l.label}
                        </Link>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>
          ))}
          <div className="pt-4">
            <Button href={`${SITE.appUrl}/sign-up`} external className="w-full">
              Get started
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}

function NavEntry({
  item,
  open,
  onOpen,
}: {
  item: NavItem;
  open: boolean;
  onOpen: () => void;
}) {
  // Plain link (no dropdown).
  if (item.href) {
    return item.external ? (
      <a
        href={item.href}
        target="_blank"
        rel="noreferrer noopener"
        onMouseEnter={onOpen}
        className="rounded-md px-3 py-2 text-sm text-ink/60 transition-colors hover:text-ink"
      >
        {item.label}
      </a>
    ) : (
      <Link
        href={item.href}
        onMouseEnter={onOpen}
        className="rounded-md px-3 py-2 text-sm text-ink/60 transition-colors hover:text-ink"
      >
        {item.label}
      </Link>
    );
  }

  // Dropdown.
  return (
    <div className="relative" onMouseEnter={onOpen}>
      <button
        className={`flex items-center gap-1 rounded-md px-3 py-2 text-sm transition-colors ${
          open ? "text-ink" : "text-ink/60 hover:text-ink"
        }`}
      >
        {item.label}
        <span className={`text-[9px] transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>

      {open && item.columns && (
        <div className="absolute left-0 top-full pt-2">
          <div className="flex gap-8 rounded-xl border border-ink/10 bg-paper-50 p-5 shadow-lg">
            {item.columns.map((col) => (
              <div key={col.title} className="min-w-[220px]">
                <div className="eyebrow mb-3 text-ink/40">{col.title}</div>
                <ul className="space-y-1">
                  {col.links.map((l) => {
                    const cls =
                      "block rounded-lg px-3 py-2 transition-colors hover:bg-ink/[0.03]";
                    const inner = (
                      <>
                        <div className="text-sm font-medium text-ink">{l.label}</div>
                        {l.desc && (
                          <div className="mt-0.5 text-xs text-ink/50">{l.desc}</div>
                        )}
                      </>
                    );
                    return (
                      <li key={l.href}>
                        {l.external ? (
                          <a href={l.href} target="_blank" rel="noreferrer noopener" className={cls}>
                            {inner}
                          </a>
                        ) : (
                          <Link href={l.href} className={cls}>
                            {inner}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MobileLink({ item, onNav }: { item: NavItem; onNav: () => void }) {
  if (item.external) {
    return (
      <a
        href={item.href}
        target="_blank"
        rel="noreferrer noopener"
        onClick={onNav}
        className="block text-sm font-medium text-ink"
      >
        {item.label}
      </a>
    );
  }
  return (
    <Link href={item.href!} onClick={onNav} className="block text-sm font-medium text-ink">
      {item.label}
    </Link>
  );
}

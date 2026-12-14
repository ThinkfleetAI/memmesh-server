import React, { useState } from 'react';
import { ExternalLink } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface SourceItem {
  title: string;
  url: string;
  favicon?: string;
  /** Optional short label shown on the pill (e.g. "external", "arxiv") */
  source?: string;
}

export interface SourceCardsConfig {
  sources: SourceItem[];
  /** Optional label above the pills (default: "Sources") */
  label?: string;
}

export function parseSourceCardsConfig(raw: string): SourceCardsConfig | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.sources)) return null;
    return parsed as SourceCardsConfig;
  } catch {
    return null;
  }
}

function getFaviconUrl(url: string): string {
  try {
    const { hostname } = new URL(url);
    return `https://www.google.com/s2/favicons?domain=${hostname}&sz=32`;
  } catch {
    return '';
  }
}

function getDomainLabel(url: string): string {
  try {
    const { hostname } = new URL(url);
    return hostname.replace(/^www\./, '').split('.')[0];
  } catch {
    return '';
  }
}

interface SourcePillProps {
  source: SourceItem;
  index: number;
}

const SourcePill: React.FC<SourcePillProps> = ({ source, index }) => {
  const faviconSrc = source.favicon || getFaviconUrl(source.url);
  const label = source.source || getDomainLabel(source.url);

  return (
    <a
      href={source.url}
      target="_blank"
      rel="noreferrer noopener"
      title={source.title}
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full',
        'bg-muted/60 hover:bg-muted border border-border/40',
        'text-xs font-medium text-foreground/80 hover:text-foreground',
        'transition-colors cursor-pointer no-underline',
        'max-w-[180px]',
      )}
    >
      {faviconSrc && (
        <img
          src={faviconSrc}
          alt=""
          className="w-3.5 h-3.5 rounded-sm flex-shrink-0"
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = 'none';
          }}
        />
      )}
      <span className="truncate">{label}</span>
      <span className="text-muted-foreground/60 flex-shrink-0">{index + 1}</span>
    </a>
  );
};

const INITIAL_VISIBLE = 5;

export const SourceCards: React.FC<{ config: SourceCardsConfig }> = React.memo(
  ({ config }) => {
    const [expanded, setExpanded] = useState(false);
    const { sources, label } = config;

    if (!sources || sources.length === 0) return null;

    const visibleSources = expanded
      ? sources
      : sources.slice(0, INITIAL_VISIBLE);
    const hiddenCount = sources.length - INITIAL_VISIBLE;

    return (
      <div className="my-3">
        {label && (
          <p className="text-xs text-muted-foreground mb-1.5 flex items-center gap-1">
            <ExternalLink className="h-3 w-3" />
            {label}
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          {visibleSources.map((source, i) => (
            <SourcePill key={i} source={source} index={i} />
          ))}
          {!expanded && hiddenCount > 0 && (
            <button
              onClick={() => setExpanded(true)}
              className={cn(
                'inline-flex items-center px-2.5 py-1 rounded-full',
                'bg-primary/10 hover:bg-primary/20 border border-primary/20',
                'text-xs font-medium text-primary',
                'transition-colors cursor-pointer',
              )}
            >
              +{hiddenCount} more
            </button>
          )}
        </div>
      </div>
    );
  },
);

SourceCards.displayName = 'SourceCards';

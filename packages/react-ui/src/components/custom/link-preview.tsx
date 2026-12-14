import React from 'react';
import { ExternalLink, Globe } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface LinkPreviewItem {
  url: string;
  title: string;
  description?: string;
  image?: string;
  favicon?: string;
  /** Site name label (e.g. "Wikipedia", "GitHub") */
  siteName?: string;
}

export interface LinkPreviewConfig {
  links: LinkPreviewItem[];
}

export function parseLinkPreviewConfig(raw: string): LinkPreviewConfig | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.links)) return null;
    return parsed as LinkPreviewConfig;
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

function getDomain(url: string): string {
  try {
    const { hostname } = new URL(url);
    return hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const LinkCard: React.FC<{ link: LinkPreviewItem }> = ({ link }) => {
  const faviconSrc = link.favicon || getFaviconUrl(link.url);
  const siteName = link.siteName || getDomain(link.url);

  return (
    <a
      href={link.url}
      target="_blank"
      rel="noreferrer noopener"
      className={cn(
        'flex rounded-lg border border-border/60 overflow-hidden',
        'bg-card hover:bg-accent/30 transition-colors',
        'no-underline group cursor-pointer',
        link.image ? 'h-[100px]' : 'h-auto',
      )}
    >
      {/* Text content */}
      <div className="flex-1 min-w-0 p-3 flex flex-col justify-center">
        {/* Site info */}
        <div className="flex items-center gap-1.5 mb-1">
          {faviconSrc ? (
            <img
              src={faviconSrc}
              alt=""
              className="w-3.5 h-3.5 rounded-sm flex-shrink-0"
              onError={(e) => {
                (e.target as HTMLImageElement).style.display = 'none';
              }}
            />
          ) : (
            <Globe className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
          )}
          <span className="text-xs text-muted-foreground truncate">
            {siteName}
          </span>
          <ExternalLink className="w-3 h-3 text-muted-foreground/50 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" />
        </div>

        {/* Title */}
        <h4 className="text-sm font-medium text-foreground line-clamp-1 group-hover:text-primary transition-colors">
          {link.title}
        </h4>

        {/* Description */}
        {link.description && (
          <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
            {link.description}
          </p>
        )}
      </div>

      {/* Preview image */}
      {link.image && (
        <div className="w-[120px] flex-shrink-0">
          <img
            src={link.image}
            alt=""
            className="w-full h-full object-cover"
            loading="lazy"
            onError={(e) => {
              (e.target as HTMLImageElement).parentElement!.style.display = 'none';
            }}
          />
        </div>
      )}
    </a>
  );
};

export const LinkPreview: React.FC<{ config: LinkPreviewConfig }> = React.memo(
  ({ config }) => {
    const { links } = config;
    if (!links || links.length === 0) return null;

    const isSingle = links.length === 1;

    return (
      <div className={cn('my-3', isSingle ? '' : 'grid gap-2 grid-cols-1')}>
        {links.map((link, i) => (
          <LinkCard key={i} link={link} />
        ))}
      </div>
    );
  },
);

LinkPreview.displayName = 'LinkPreview';

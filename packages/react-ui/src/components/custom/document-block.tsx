import { t } from 'i18next';
import { ChevronDown, ChevronUp, Download, FileText } from 'lucide-react';
import React, { useState, useMemo, useEffect, useRef } from 'react';

import { MarkdownVariant } from '@activepieces/shared';
import { ApMarkdown } from '@/components/custom/markdown';
import { Button } from '@/components/ui/button';
import { authenticationSession } from '@/lib/authentication-session';

export interface DocumentConfig {
  fileName: string;
  fileId: string;
  content: string;
}

export function parseDocumentConfig(raw: string): DocumentConfig | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.fileName || !parsed.content) return null;
    return parsed as DocumentConfig;
  } catch {
    return null;
  }
}

interface DocumentBlockProps {
  config: DocumentConfig;
}

export const DocumentBlock: React.FC<DocumentBlockProps> = React.memo(
  ({ config }) => {
    const [expanded, setExpanded] = useState(true);
    const [displayedLines, setDisplayedLines] = useState(0);
    const contentRef = useRef<HTMLDivElement>(null);

    const lines = useMemo(
      () => config.content.split('\n'),
      [config.content],
    );

    // Typewriter effect: reveal lines progressively
    useEffect(() => {
      if (displayedLines >= lines.length) return;
      const timer = setTimeout(
        () => setDisplayedLines((prev) => Math.min(prev + 3, lines.length)),
        30,
      );
      return () => clearTimeout(timer);
    }, [displayedLines, lines.length]);

    // Auto-scroll as new lines appear
    useEffect(() => {
      if (contentRef.current && expanded) {
        contentRef.current.scrollTop = contentRef.current.scrollHeight;
      }
    }, [displayedLines, expanded]);

    const visibleContent = lines.slice(0, displayedLines).join('\n');
    const isComplete = displayedLines >= lines.length;

    const projectId = authenticationSession.getProjectId() ?? '';
    const downloadUrl = `/api/v1/projects/${projectId}/chat-attachments/${config.fileId}`;

    return (
      <div className="rounded-lg border bg-card my-2 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2 bg-muted/50 border-b">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-sm font-medium truncate">
              {config.fileName}
            </span>
            {!isComplete && (
              <span className="text-xs text-primary animate-pulse">
                {t('writing...')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <a href={downloadUrl} download>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                title={t('Download')}
              >
                <Download className="h-3.5 w-3.5" />
              </Button>
            </a>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setExpanded(!expanded)}
              title={expanded ? t('Collapse') : t('Expand')}
            >
              {expanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        </div>

        {/* Content preview */}
        {expanded && (
          <div
            ref={contentRef}
            className="max-h-[400px] overflow-y-auto px-4 py-3"
          >
            <ApMarkdown
              markdown={visibleContent}
              variant={MarkdownVariant.BORDERLESS}
              className="text-sm"
            />
          </div>
        )}
      </div>
    );
  },
);

DocumentBlock.displayName = 'DocumentBlock';

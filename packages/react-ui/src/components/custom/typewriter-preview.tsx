import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FileText, Code, Check } from 'lucide-react';

import { cn } from '@/lib/utils';

import { ApMarkdown } from './markdown';
import { MarkdownVariant } from '@activepieces/shared';

export interface ArtifactContentPayload {
  filename: string;
  content: string;
  language: string;
  toolName: string;
}

/** Characters revealed per frame (~60fps) */
const CHARS_PER_FRAME = 12;
/** Delay between frames in ms */
const FRAME_DELAY = 16;

function getFileIcon(language: string) {
  const codeExts = ['ts', 'tsx', 'js', 'jsx', 'py', 'go', 'rs', 'java', 'rb', 'sh', 'bash', 'sql', 'css', 'scss'];
  if (codeExts.includes(language)) {
    return <Code className="h-4 w-4 text-green-500" />;
  }
  return <FileText className="h-4 w-4 text-amber-500" />;
}

function isMarkdownLike(language: string): boolean {
  return ['md', 'markdown', 'txt', 'text', ''].includes(language);
}

interface TypewriterPreviewProps {
  artifact: ArtifactContentPayload;
  className?: string;
}

export const TypewriterPreview: React.FC<TypewriterPreviewProps> = React.memo(
  ({ artifact, className }) => {
    const { filename, content, language } = artifact;
    const [visibleLength, setVisibleLength] = useState(0);
    const [isComplete, setIsComplete] = useState(false);
    const animationRef = useRef<number | null>(null);
    const containerRef = useRef<HTMLDivElement>(null);

    const animate = useCallback(() => {
      setVisibleLength((prev) => {
        const next = prev + CHARS_PER_FRAME;
        if (next >= content.length) {
          setIsComplete(true);
          return content.length;
        }
        animationRef.current = requestAnimationFrame(animate);
        return next;
      });
    }, [content.length]);

    useEffect(() => {
      // Reset animation when content changes
      setVisibleLength(0);
      setIsComplete(false);

      // Start animation after a brief delay for the panel to open
      const timer = setTimeout(() => {
        animationRef.current = requestAnimationFrame(animate);
      }, 200);

      return () => {
        clearTimeout(timer);
        if (animationRef.current) {
          cancelAnimationFrame(animationRef.current);
        }
      };
    }, [content, animate]);

    // Auto-scroll to bottom as content appears
    useEffect(() => {
      if (containerRef.current) {
        containerRef.current.scrollTop = containerRef.current.scrollHeight;
      }
    }, [visibleLength]);

    const visibleContent = content.slice(0, visibleLength);
    const useMarkdown = isMarkdownLike(language);

    return (
      <div className={cn('flex flex-col', className)}>
        {/* Header */}
        <div className="flex items-center gap-2 px-3 py-2 border-b border-border/40 bg-muted/30">
          {getFileIcon(language)}
          <span className="text-sm font-medium truncate flex-1">{filename}</span>
          {isComplete ? (
            <div className="flex items-center gap-1 text-xs text-green-600">
              <Check className="h-3 w-3" />
              <span>Done</span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <div className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              <span className="text-xs text-muted-foreground">Writing...</span>
            </div>
          )}
        </div>

        {/* Content preview */}
        <div
          ref={containerRef}
          className="flex-1 overflow-y-auto overflow-x-hidden min-h-0"
        >
          {useMarkdown ? (
            <div className="px-3 py-2 text-sm">
              <ApMarkdown
                markdown={visibleContent}
                variant={MarkdownVariant.BORDERLESS}
                className="text-xs"
              />
              {!isComplete && (
                <span className="inline-block w-0.5 h-4 bg-primary animate-pulse ml-0.5 align-text-bottom" />
              )}
            </div>
          ) : (
            <pre className="px-3 py-2 text-xs font-mono whitespace-pre-wrap break-words">
              <code>{visibleContent}</code>
              {!isComplete && (
                <span className="inline-block w-1.5 h-3.5 bg-primary animate-pulse align-text-bottom" />
              )}
            </pre>
          )}
        </div>

        {/* Progress bar */}
        {!isComplete && (
          <div className="h-0.5 bg-muted">
            <div
              className="h-full bg-primary transition-all duration-100 ease-linear"
              style={{ width: `${Math.min((visibleLength / content.length) * 100, 100)}%` }}
            />
          </div>
        )}
      </div>
    );
  },
);

TypewriterPreview.displayName = 'TypewriterPreview';

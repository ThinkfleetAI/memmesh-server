import React, { useState, useCallback } from 'react';
import { X, ZoomIn } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface ImageItem {
  url: string;
  alt?: string;
  caption?: string;
  /** Optional source attribution */
  source?: string;
}

export interface ImageGridConfig {
  images: ImageItem[];
  /** Optional title above the grid */
  title?: string;
  /** Grid columns: 2 | 3 | 4 (default: auto based on count) */
  columns?: number;
}

export function parseImageGridConfig(raw: string): ImageGridConfig | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.images)) return null;
    return parsed as ImageGridConfig;
  } catch {
    return null;
  }
}

interface LightboxProps {
  image: ImageItem;
  onClose: () => void;
}

const Lightbox: React.FC<LightboxProps> = ({ image, onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
      onClick={onClose}
    >
      <button
        onClick={onClose}
        className="absolute top-4 right-4 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors"
      >
        <X className="h-5 w-5" />
      </button>
      <div
        className="max-w-[90vw] max-h-[90vh] flex flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={image.url}
          alt={image.alt || ''}
          className="max-w-full max-h-[85vh] object-contain rounded-lg"
        />
        {(image.caption || image.source) && (
          <div className="mt-2 text-center">
            {image.caption && (
              <p className="text-white text-sm">{image.caption}</p>
            )}
            {image.source && (
              <p className="text-white/60 text-xs mt-0.5">{image.source}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

function getGridCols(count: number, specified?: number): string {
  if (specified) {
    const colMap: Record<number, string> = {
      2: 'grid-cols-2',
      3: 'grid-cols-3',
      4: 'grid-cols-4',
    };
    return colMap[specified] || 'grid-cols-3';
  }
  if (count === 1) return 'grid-cols-1';
  if (count === 2) return 'grid-cols-2';
  if (count <= 4) return 'grid-cols-2';
  return 'grid-cols-3';
}

export const ImageGrid: React.FC<{ config: ImageGridConfig }> = React.memo(
  ({ config }) => {
    const [lightboxImage, setLightboxImage] = useState<ImageItem | null>(null);
    const { images, title, columns } = config;

    const openLightbox = useCallback((img: ImageItem) => {
      setLightboxImage(img);
    }, []);

    const closeLightbox = useCallback(() => {
      setLightboxImage(null);
    }, []);

    if (!images || images.length === 0) return null;

    const gridCols = getGridCols(images.length, columns);
    const isSingle = images.length === 1;

    return (
      <div className="my-3">
        {title && (
          <p className="text-sm font-medium mb-2">{title}</p>
        )}
        <div className={cn('grid gap-2', gridCols)}>
          {images.map((img, i) => (
            <div
              key={i}
              className={cn(
                'group relative rounded-lg overflow-hidden border border-border/40 cursor-pointer',
                'bg-muted/30 hover:border-border transition-colors',
                isSingle ? 'max-h-[400px]' : 'aspect-square',
              )}
              onClick={() => openLightbox(img)}
            >
              <img
                src={img.url}
                alt={img.alt || `Image ${i + 1}`}
                className={cn(
                  'w-full h-full',
                  isSingle ? 'object-contain max-h-[400px]' : 'object-cover',
                )}
                loading="lazy"
              />
              {/* Hover overlay */}
              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                <ZoomIn className="h-6 w-6 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-lg" />
              </div>
              {/* Caption overlay */}
              {img.caption && (
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent px-2 py-1.5">
                  <p className="text-white text-xs truncate">{img.caption}</p>
                </div>
              )}
            </div>
          ))}
        </div>
        {lightboxImage && (
          <Lightbox image={lightboxImage} onClose={closeLightbox} />
        )}
      </div>
    );
  },
);

ImageGrid.displayName = 'ImageGrid';

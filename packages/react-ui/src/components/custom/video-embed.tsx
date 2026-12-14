import React, { useState, useRef } from 'react';
import { Play, Pause, Maximize2, Download, Volume2, VolumeX } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface VideoEmbedConfig {
  url: string;
  title?: string;
  /** Poster/thumbnail image URL */
  poster?: string;
  /** MIME type (default: video/mp4) */
  type?: string;
  /** Whether to show download button */
  downloadable?: boolean;
}

export function parseVideoEmbedConfig(raw: string): VideoEmbedConfig | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.url !== 'string') return null;
    return parsed as VideoEmbedConfig;
  } catch {
    return null;
  }
}

export const VideoEmbed: React.FC<{ config: VideoEmbedConfig }> = React.memo(
  ({ config }) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [showControls, setShowControls] = useState(true);
    const [hasStarted, setHasStarted] = useState(false);

    const togglePlay = () => {
      const video = videoRef.current;
      if (!video) return;

      if (video.paused) {
        video.play();
        setIsPlaying(true);
        setHasStarted(true);
      } else {
        video.pause();
        setIsPlaying(false);
      }
    };

    const toggleMute = (e: React.MouseEvent) => {
      e.stopPropagation();
      const video = videoRef.current;
      if (!video) return;
      video.muted = !video.muted;
      setIsMuted(video.muted);
    };

    const toggleFullscreen = (e: React.MouseEvent) => {
      e.stopPropagation();
      const video = videoRef.current;
      if (!video) return;
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else {
        video.requestFullscreen();
      }
    };

    return (
      <div className="my-3 rounded-lg overflow-hidden border border-border/60 bg-black">
        {config.title && (
          <div className="px-3 py-2 bg-card border-b border-border/40">
            <p className="text-sm font-medium text-foreground">{config.title}</p>
          </div>
        )}
        <div
          className="relative group cursor-pointer"
          onClick={togglePlay}
          onMouseEnter={() => setShowControls(true)}
          onMouseLeave={() => setShowControls(isPlaying ? false : true)}
        >
          <video
            ref={videoRef}
            src={config.url}
            poster={config.poster}
            className="w-full max-h-[400px] object-contain"
            preload="metadata"
            onEnded={() => {
              setIsPlaying(false);
              setShowControls(true);
            }}
            onPause={() => setIsPlaying(false)}
            onPlay={() => setIsPlaying(true)}
          >
            <source src={config.url} type={config.type || 'video/mp4'} />
          </video>

          {/* Play/Pause overlay */}
          {!hasStarted && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30">
              <div className="w-14 h-14 rounded-full bg-white/90 flex items-center justify-center shadow-lg">
                <Play className="h-6 w-6 text-black ml-0.5" />
              </div>
            </div>
          )}

          {/* Controls bar */}
          {hasStarted && (
            <div
              className={cn(
                'absolute bottom-0 left-0 right-0 px-3 py-2',
                'bg-gradient-to-t from-black/70 to-transparent',
                'flex items-center gap-2 transition-opacity',
                showControls || !isPlaying ? 'opacity-100' : 'opacity-0',
              )}
            >
              <button
                onClick={(e) => { e.stopPropagation(); togglePlay(); }}
                className="text-white hover:text-white/80 transition-colors"
              >
                {isPlaying ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
              </button>

              <div className="flex-1" />

              <button
                onClick={toggleMute}
                className="text-white hover:text-white/80 transition-colors"
              >
                {isMuted ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>

              {config.downloadable !== false && (
                <a
                  href={config.url}
                  download
                  onClick={(e) => e.stopPropagation()}
                  className="text-white hover:text-white/80 transition-colors"
                >
                  <Download className="h-4 w-4" />
                </a>
              )}

              <button
                onClick={toggleFullscreen}
                className="text-white hover:text-white/80 transition-colors"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  },
);

VideoEmbed.displayName = 'VideoEmbed';

import { t } from 'i18next';
import { Camera, Mic, Pause, Play, RotateCcw, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';

/**
 * In-browser webcam / mic recorder. Wraps `navigator.mediaDevices.getUserMedia()`
 * + `MediaRecorder` so operators can record their own training footage (video)
 * or voice sample (audio) without leaving the page or installing anything.
 *
 * Fallback path: when `getUserMedia` isn't available (insecure HTTP, denied
 * permission, no devices), the parent should still expose its existing
 * file-upload affordance so the operator isn't stuck.
 *
 * Mobile: works on iOS Safari + Android Chrome — both implement getUserMedia.
 * iOS prefers the front camera by default when `facingMode: 'user'` is set,
 * which is what we want for selfie-style training footage.
 */

export type MediaMode = 'video' | 'audio';

export type MediaCaptureProps = {
  mode: MediaMode;
  /** Suggested file name (without extension) for the resulting File. */
  fileName?: string;
  /**
   * Soft cap so operators don't accidentally record a 20-minute training.
   * Recording auto-stops when reached. Default 6 min for video, 5 min for audio.
   */
  maxDurationSeconds?: number;
  onCapture: (file: File) => void;
};

type RecState = 'idle' | 'preview' | 'recording' | 'paused' | 'review' | 'unsupported';

export function MediaCapture({
  mode,
  fileName,
  maxDurationSeconds,
  onCapture,
}: MediaCaptureProps) {
  const cap = maxDurationSeconds ?? (mode === 'video' ? 360 : 300);
  const [state, setState] = useState<RecState>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const reviewVideoRef = useRef<HTMLVideoElement | null>(null);
  const tickerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reviewBlobRef = useRef<Blob | null>(null);
  const reviewUrlRef = useRef<string | null>(null);

  // Detect support up front so we can render an honest fallback if absent.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setState('unsupported');
      setErrorMsg(t("Your browser doesn't support in-page recording. Use the upload button instead."));
    }
  }, []);

  // Cleanup any active stream / object URL on unmount.
  useEffect(() => {
    return () => {
      stopAllTracks();
      if (tickerRef.current) clearInterval(tickerRef.current);
      if (reviewUrlRef.current) URL.revokeObjectURL(reviewUrlRef.current);
    };
  }, []);

  // Attach the live stream to the <video> element once it's mounted.
  // The element doesn't render in the 'idle' state, so we can't set
  // srcObject inside the click handler — videoRef.current is null
  // there. This effect runs after the state transition to 'preview'
  // mounts the element, and re-runs if state cycles via retake.
  useEffect(() => {
    if (mode !== 'video') return;
    const showsVideo =
      state === 'preview' || state === 'recording' || state === 'paused';
    if (!showsVideo) return;
    const el = videoRef.current;
    const stream = streamRef.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
      el.play().catch(() => undefined);
    }
  }, [state, mode]);

  const stopAllTracks = () => {
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
  };

  const startPreview = async () => {
    setErrorMsg(null);
    try {
      const constraints: MediaStreamConstraints = mode === 'video'
        ? { video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true }
        : { audio: true };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;
      // Don't try to wire srcObject here — the <video> element doesn't
      // mount until state !== 'idle', so videoRef is still null. The
      // useEffect below handles attachment once the element is in the
      // DOM.
      setState('preview');
    } catch (err) {
      const name = err instanceof Error ? err.name : 'Error';
      const msg =
        name === 'NotAllowedError'
          ? t('Permission denied — enable camera/mic access for this site and try again.')
          : name === 'NotFoundError'
          ? t('No camera / microphone found on this device.')
          : t('Could not access camera / microphone.');
      setErrorMsg(msg);
      toast.error(msg);
      setState('unsupported');
    }
  };

  const startRecording = () => {
    if (!streamRef.current) return;
    chunksRef.current = [];
    const mimeType = pickMimeType(mode);
    const recorder = new MediaRecorder(
      streamRef.current,
      mimeType ? { mimeType } : undefined,
    );
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, {
        type: mimeType || (mode === 'video' ? 'video/webm' : 'audio/webm'),
      });
      reviewBlobRef.current = blob;
      if (reviewUrlRef.current) URL.revokeObjectURL(reviewUrlRef.current);
      reviewUrlRef.current = URL.createObjectURL(blob);
      stopAllTracks();
      setState('review');
    };
    recorderRef.current = recorder;
    recorder.start();
    setElapsed(0);
    tickerRef.current = setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 1;
        if (next >= cap) stopRecording();
        return next;
      });
    }, 1000);
    setState('recording');
  };

  const stopRecording = () => {
    if (tickerRef.current) {
      clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const pauseRecording = () => {
    recorderRef.current?.pause();
    if (tickerRef.current) {
      clearInterval(tickerRef.current);
      tickerRef.current = null;
    }
    setState('paused');
  };

  const resumeRecording = () => {
    recorderRef.current?.resume();
    tickerRef.current = setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 1;
        if (next >= cap) stopRecording();
        return next;
      });
    }, 1000);
    setState('recording');
  };

  const retake = () => {
    if (reviewUrlRef.current) URL.revokeObjectURL(reviewUrlRef.current);
    reviewUrlRef.current = null;
    reviewBlobRef.current = null;
    setElapsed(0);
    startPreview();
  };

  const acceptReview = () => {
    const blob = reviewBlobRef.current;
    if (!blob) return;
    const ext = blob.type.includes('webm') ? 'webm' : blob.type.includes('mp4') ? 'mp4' : mode === 'video' ? 'webm' : 'webm';
    const base = fileName ?? (mode === 'video' ? 'avatar-recording' : 'voice-sample');
    const file = new File([blob], `${base}.${ext}`, { type: blob.type });
    onCapture(file);
  };

  if (state === 'unsupported') {
    return (
      <div className="rounded-md border-2 border-dashed p-6 text-center">
        {mode === 'video' ? (
          <Camera className="size-6 mx-auto text-muted-foreground mb-2" />
        ) : (
          <Mic className="size-6 mx-auto text-muted-foreground mb-2" />
        )}
        <p className="text-sm font-medium mb-1">{t('In-page recording unavailable')}</p>
        <p className="text-xs text-muted-foreground">
          {errorMsg ?? t("Your browser doesn't support in-page recording.")}
        </p>
      </div>
    );
  }

  if (state === 'review') {
    return (
      <div className="rounded-md border p-3 space-y-3">
        {mode === 'video' && reviewUrlRef.current ? (
          <video
            ref={reviewVideoRef}
            src={reviewUrlRef.current}
            controls
            className="w-full max-h-[360px] rounded-md bg-black"
          />
        ) : (
          <audio
            src={reviewUrlRef.current ?? undefined}
            controls
            className="w-full"
          />
        )}
        <div className="text-xs text-muted-foreground">
          {t('{n} seconds recorded — preview above. Use this take or record again.', { n: elapsed })}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={retake}>
            <RotateCcw className="size-3.5 mr-1.5" />
            {t('Record again')}
          </Button>
          <Button size="sm" onClick={acceptReview}>
            {t('Use this take')}
          </Button>
        </div>
      </div>
    );
  }

  if (state === 'idle') {
    return (
      <div className="rounded-md border-2 border-dashed p-6 text-center">
        {mode === 'video' ? (
          <Camera className="size-6 mx-auto text-muted-foreground mb-2" />
        ) : (
          <Mic className="size-6 mx-auto text-muted-foreground mb-2" />
        )}
        <p className="text-sm mb-2">
          {mode === 'video'
            ? t('Record yourself talking to the camera.')
            : t('Record a 30-60 second voice sample.')}
        </p>
        <Button size="sm" onClick={startPreview}>
          {mode === 'video' ? <Camera className="size-3.5 mr-1.5" /> : <Mic className="size-3.5 mr-1.5" />}
          {t('Open {kind}', { kind: mode === 'video' ? 'camera' : 'microphone' })}
        </Button>
        <p className="text-[11px] text-muted-foreground mt-2">
          {t('We never upload until you accept the take below.')}
        </p>
      </div>
    );
  }

  // preview / recording / paused all show the live preview area
  const recording = state === 'recording' || state === 'paused';
  return (
    <div className="rounded-md border p-3 space-y-3">
      {mode === 'video' ? (
        <video
          ref={videoRef}
          muted
          playsInline
          className="w-full max-h-[360px] rounded-md bg-black"
        />
      ) : (
        <div className="rounded-md bg-muted p-6 text-center">
          <Mic className={`size-8 mx-auto mb-2 ${state === 'recording' ? 'text-rose-600 animate-pulse' : 'text-muted-foreground'}`} />
          <p className="text-xs text-muted-foreground">
            {state === 'recording' ? t('Recording — speak naturally.') : t('Microphone ready.')}
          </p>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-mono">
          {formatTime(elapsed)} / {formatTime(cap)}
          {state === 'recording' && (
            <span className="ml-2 inline-flex items-center text-rose-600">
              <span className="size-1.5 rounded-full bg-rose-600 animate-pulse mr-1" />
              {t('Live')}
            </span>
          )}
        </div>
        <div className="flex gap-1.5">
          {state === 'preview' && (
            <Button size="sm" onClick={startRecording}>
              <Play className="size-3.5 mr-1" />
              {t('Start recording')}
            </Button>
          )}
          {state === 'recording' && (
            <>
              <Button size="sm" variant="outline" onClick={pauseRecording}>
                <Pause className="size-3.5 mr-1" />
                {t('Pause')}
              </Button>
              <Button size="sm" variant="destructive" onClick={stopRecording}>
                <Square className="size-3.5 mr-1" />
                {t('Stop')}
              </Button>
            </>
          )}
          {state === 'paused' && (
            <>
              <Button size="sm" onClick={resumeRecording}>
                <Play className="size-3.5 mr-1" />
                {t('Resume')}
              </Button>
              <Button size="sm" variant="destructive" onClick={stopRecording}>
                <Square className="size-3.5 mr-1" />
                {t('Stop & review')}
              </Button>
            </>
          )}
          {(state === 'preview' || recording) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                stopAllTracks();
                if (tickerRef.current) clearInterval(tickerRef.current);
                setElapsed(0);
                setState('idle');
              }}
            >
              {t('Cancel')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function pickMimeType(mode: MediaMode): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = mode === 'video'
    ? ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']
    : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/mpeg'];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return null;
}

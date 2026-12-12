import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { getLiveProgressMs } from '@/utils/playbackClock';

export function extractYouTubeVideoId(url?: string): string | null {
  if (!url) return null;
  const watchMatch = url.match(/[?&]v=([^&#]+)/);
  if (watchMatch?.[1]) return watchMatch[1];
  const shortsMatch = url.match(/\/shorts\/([^/?#]+)/);
  if (shortsMatch?.[1]) return shortsMatch[1];
  const shortUrlMatch = url.match(/youtu\.be\/([^/?#]+)/);
  return shortUrlMatch?.[1] ?? null;
}

interface YouTubeVideoBackdropProps {
  videoId: string | null;
  isPlaying: boolean;
  appearance?: 'kinetic' | 'ambient';
  onReadyChange?: (ready: boolean) => void;
}

export const YouTubeVideoBackdrop = memo(function YouTubeVideoBackdrop({
  videoId,
  isPlaying,
  appearance = 'kinetic',
  onReadyChange,
}: YouTubeVideoBackdropProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeTimeRef = useRef<number>(0);
  const lastSeekAtRef = useRef<number>(0);
  const [embedFailed, setEmbedFailed] = useState(false);
  const [embedReady, setEmbedReady] = useState(false);

  useEffect(() => {
    setEmbedFailed(false);
    setEmbedReady(false);
    onReadyChange?.(false);
    iframeTimeRef.current = getLiveProgressMs() / 1000;
  }, [videoId, onReadyChange]);

  const sendCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  }, []);

  useEffect(() => {
    if (!videoId) return;
    const onMessage = (event: MessageEvent) => {
      if (typeof event.origin !== 'string' || !event.origin.includes('youtube')) return;
      if (typeof event.data !== 'string') return;
      try {
        const msg = JSON.parse(event.data) as {
          event?: string;
          info?: number | { currentTime?: number; playerState?: number };
        };
        if (msg.event === 'onError') {
          setEmbedFailed(true);
          onReadyChange?.(false);
          return;
        }
        if (msg.event === 'onReady') {
          setEmbedReady(true);
          onReadyChange?.(true);
          const sec = Math.max(0, getLiveProgressMs() / 1000);
          sendCommand('seekTo', [sec, true]);
          sendCommand(isPlaying ? 'playVideo' : 'pauseVideo');
          return;
        }
        if (msg.event === 'infoDelivery' && msg.info && typeof msg.info === 'object') {
          if (typeof msg.info.currentTime === 'number') {
            iframeTimeRef.current = msg.info.currentTime;
          }
        }
      } catch {
        // Ignore non-JSON postMessages
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [videoId, isPlaying, sendCommand, onReadyChange]);

  useEffect(() => {
    if (!videoId || !embedReady || embedFailed) return;
    sendCommand(isPlaying ? 'playVideo' : 'pauseVideo');
    const syncTimer = window.setInterval(() => {
      const now = Date.now();
      if (now - lastSeekAtRef.current < 4500) return;
      const targetSec = Math.max(0, getLiveProgressMs() / 1000);
      if (Math.abs(targetSec - iframeTimeRef.current) > 4.0) {
        sendCommand('seekTo', [targetSec, true]);
        iframeTimeRef.current = targetSec;
        lastSeekAtRef.current = now;
      }
    }, 2500);
    return () => window.clearInterval(syncTimer);
  }, [videoId, embedReady, embedFailed, isPlaying, sendCommand]);

  if (!videoId || embedFailed) return null;

  const filterStyle =
    appearance === 'ambient'
      ? 'blur(14px) saturate(1.26) brightness(0.46) contrast(1.06)'
      : 'saturate(1.18) brightness(0.56) contrast(1.08)';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-700 ${
        embedReady ? (appearance === 'ambient' ? 'opacity-80' : 'opacity-100') : 'opacity-0'
      }`}
    >
      <iframe
        ref={iframeRef}
        key={videoId}
        title="YouTube Video Backdrop"
        src={`https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&controls=0&rel=0&playsinline=1&enablejsapi=1&modestbranding=1&iv_load_policy=3&disablekb=1&loop=1&playlist=${videoId}&start=${Math.floor(Math.max(0, getLiveProgressMs() / 1000))}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => {
          const win = iframeRef.current?.contentWindow;
          if (win) {
            win.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
            window.setTimeout(() => {
              setEmbedReady(true);
              onReadyChange?.(true);
            }, 700);
          }
        }}
        style={{ filter: filterStyle }}
        className="pointer-events-none absolute left-1/2 top-1/2 h-[max(100%,56.25vw)] w-[max(100%,177.78vh)] -translate-x-1/2 -translate-y-1/2 scale-110 border-0"
      />
    </div>
  );
});

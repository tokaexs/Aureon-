import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import { getLiveProgressMs } from '@/utils/playbackClock';

export function extractYouTubeVideoId(url?: string, artUrl?: string): string | null {
  for (const candidate of [url, artUrl]) {
    if (!candidate) continue;
    const watchMatch = candidate.match(/[?&]v=([^&#]+)/);
    if (watchMatch?.[1]) return watchMatch[1];
    const shortsMatch = candidate.match(/\/shorts\/([^/?#]+)/);
    if (shortsMatch?.[1]) return shortsMatch[1];
    const shortUrlMatch = candidate.match(/youtu\.be\/([^/?#]+)/);
    if (shortUrlMatch?.[1]) return shortUrlMatch[1];
    const thumbMatch = candidate.match(/i\.ytimg\.com\/vi(?:_webp)?\/([^/?#]+)/);
    if (thumbMatch?.[1]) return thumbMatch[1];
  }
  return null;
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
  const performanceMode = useCleflyricStore((s) => s.settings.performanceMode);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const iframeTimeRef = useRef<number>(0);
  const lastSeekAtRef = useRef<number>(0);
  const activeRateRef = useRef<number>(1);
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;
  const [embedFailed, setEmbedFailed] = useState(false);
  const [embedReady, setEmbedReady] = useState(false);

  useEffect(() => {
    setEmbedFailed(false);
    setEmbedReady(false);
    onReadyChange?.(false);
    activeRateRef.current = 1;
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
          sendCommand('unloadModule', ['captions']);
          sendCommand('unloadModule', ['cc']);
          sendCommand('setOption', ['captions', 'track', {}]);
          const sec = Math.max(0, getLiveProgressMs() / 1000);
          sendCommand('seekTo', [sec, true]);
          sendCommand(isPlayingRef.current ? 'playVideo' : 'pauseVideo');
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
  }, [videoId, sendCommand, onReadyChange]);

  useEffect(() => {
    if (!videoId || !embedReady || embedFailed) return;
    sendCommand(isPlaying ? 'playVideo' : 'pauseVideo');
    if (!isPlaying && activeRateRef.current !== 1) {
      sendCommand('setPlaybackRate', [1]);
      activeRateRef.current = 1;
    }
    const syncTimer = window.setInterval(() => {
      if (!isPlayingRef.current || document.visibilityState === 'hidden') return;
      const now = Date.now();
      const targetSec = Math.max(0, getLiveProgressMs() / 1000);
      const diff = targetSec - iframeTimeRef.current;
      const absDiff = Math.abs(diff);

      // Large jump (e.g. user scrubbed): hard seek with cooldown
      if (absDiff > 4.5 && now - lastSeekAtRef.current >= 4000) {
        if (activeRateRef.current !== 1) {
          sendCommand('setPlaybackRate', [1]);
          activeRateRef.current = 1;
        }
        sendCommand('seekTo', [targetSec, true]);
        iframeTimeRef.current = targetSec;
        lastSeekAtRef.current = now;
        return;
      }

      // Medium drift (0.9s - 4.5s): smoothly catch up via playbackRate without re-buffering
      if (absDiff > 0.9 && now - lastSeekAtRef.current >= 2500) {
        const desiredRate = diff > 0 ? 1.25 : 0.75;
        if (activeRateRef.current !== desiredRate) {
          sendCommand('setPlaybackRate', [desiredRate]);
          activeRateRef.current = desiredRate;
        }
      } else if (absDiff <= 0.35 && activeRateRef.current !== 1) {
        sendCommand('setPlaybackRate', [1]);
        activeRateRef.current = 1;
      }
    }, 1000);
    return () => window.clearInterval(syncTimer);
  }, [videoId, embedReady, embedFailed, isPlaying, sendCommand]);

  if (!videoId || embedFailed) return null;

  const filterStyle =
    appearance === 'ambient'
      ? performanceMode === 'high'
        ? 'blur(3px) saturate(1.24) brightness(0.62) contrast(1.08)'
        : 'saturate(1.18) brightness(0.58) contrast(1.06)'
      : 'saturate(1.18) brightness(0.56) contrast(1.08)';

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-700 ${
        embedReady ? (appearance === 'ambient' ? 'opacity-90' : 'opacity-100') : 'opacity-0'
      }`}
    >
      <iframe
        ref={iframeRef}
        key={videoId}
        title="YouTube Video Backdrop"
        src={`https://www.youtube.com/embed/${videoId}?autoplay=1&mute=1&controls=0&cc_load_policy=0&rel=0&playsinline=1&enablejsapi=1&modestbranding=1&iv_load_policy=3&disablekb=1&loop=1&playlist=${videoId}&start=${Math.floor(Math.max(0, getLiveProgressMs() / 1000))}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={() => {
          const win = iframeRef.current?.contentWindow;
          if (win) {
            win.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*');
            window.setTimeout(() => {
              sendCommand('unloadModule', ['captions']);
              sendCommand('unloadModule', ['cc']);
              setEmbedReady(true);
              onReadyChange?.(true);
            }, 700);
          }
        }}
        style={{ filter: filterStyle }}
        className="pointer-events-none absolute left-1/2 top-1/2 h-[max(100%,56.25vw)] w-[max(100%,177.78vh)] -translate-x-1/2 -translate-y-1/2 scale-[1.15] border-0"
      />
    </div>
  );
});

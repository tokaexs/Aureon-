import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Headphones, MicVocal, Play, Sparkles, Star } from 'lucide-react';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { LyricsStage } from '@/features/lyrics/LyricsStage';
import { StarLyricsStage } from '@/features/lyrics/StarLyricsStage';
import { useLyricsQuery } from '@/hooks/useLyricsQuery';
import { useSonoraStore } from '@/store/useSonoraStore';

const LYRICS_STYLE_OPTIONS = [
  { value: 'editorial', label: 'Editorial', icon: <MicVocal /> },
  { value: 'constellation', label: 'Constellation', icon: <Star /> },
] as const;

export function LyricsPage() {
  const track = useSonoraStore((s) => s.playback.track);
  const visualizer = useSonoraStore((s) => s.visualizer);
  const setVisualizer = useSonoraStore((s) => s.setVisualizer);
  const enterDemoMode = useSonoraStore((s) => s.enterDemoMode);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const { data: lyrics } = useLyricsQuery();

  const [styleMode, setStyleMode] = useState<'editorial' | 'constellation'>(
    visualizer === 'star' ? 'constellation' : 'editorial'
  );

  const handleStyleChange = (next: 'editorial' | 'constellation') => {
    setStyleMode(next);
    setVisualizer(next === 'constellation' ? 'star' : 'lyrics');
  };

  if (!track) {
    return (
      <section className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 pb-28 text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md"
        >
          <GlassCard className="p-8 text-center">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.05]">
              <Headphones className="h-7 w-7 text-violet-glow" />
            </div>
            <h1 className="font-display text-2xl font-bold text-white mb-2">Lyrics Stage</h1>
            <p className="text-sm text-white/65 leading-relaxed mb-6">
              Start playing a song on Spotify or launch Demo Preview to view synced lyrics and constellation typography.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <GlassButton
                size="md"
                material="tinted"
                className="bg-violet-600 text-white"
                icon={<Play />}
                iconPosition="start"
                onClick={() => enterDemoMode({ navigate: false })}
              >
                Launch Demo Preview
              </GlassButton>
              <GlassButton size="md" material="clear" onClick={() => setRoute('connect')}>
                Connect Spotify
              </GlassButton>
            </div>
          </GlassCard>
        </motion.div>
      </section>
    );
  }

  return (
    <section className="relative z-10 flex flex-1 flex-col min-h-0 px-6 lg:px-12 pt-3 pb-28 overflow-hidden">
      {/* Lyrics Page Header */}
      <div className="mx-auto mb-4 flex w-full max-w-5xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {track.albumArtUrl && (
            <img
              src={track.albumArtUrl}
              alt={track.album}
              className="h-10 w-10 rounded-xl object-cover ring-1 ring-white/15 shrink-0"
            />
          )}
          <div className="min-w-0">
            <h1 className="truncate font-display text-base sm:text-lg font-bold text-white">
              {track.title}
            </h1>
            <p className="truncate text-xs text-white/60">
              {track.artist} &bull; {lyrics?.isSynced ? 'Synced Lyrics' : 'Lyrics'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <GlassTabs
            aria-label="Lyrics layout style"
            size="sm"
            value={styleMode}
            onValueChange={(v) => handleStyleChange(v as 'editorial' | 'constellation')}
            highlightClassName="bg-violet-600"
            options={LYRICS_STYLE_OPTIONS}
          />
          <GlassButton
            size="sm"
            material="clear"
            icon={<ArrowLeft />}
            iconPosition="start"
            onClick={() => {
              if (visualizer === 'lyrics') setVisualizer('universe');
              setRoute('now-playing');
            }}
          >
            Stage
          </GlassButton>
        </div>
      </div>

      {/* Lyrics Body */}
      <div className="mx-auto flex flex-1 min-h-0 w-full max-w-5xl flex-col">
        {styleMode === 'constellation' ? (
          <div className="relative flex-1 min-h-0 w-full rounded-[24px] border border-white/10 bg-black/25 overflow-hidden">
            <StarLyricsStage withBackdrop={false} />
          </div>
        ) : (
          <div className="flex flex-1 min-h-0 w-full flex-col rounded-[24px] sonora-glass-panel p-6 sm:p-8">
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-medium text-white/80">
                <Sparkles className="h-3 w-3 text-violet-glow" />
                {lyrics?.isSynced ? 'Synced • Click any line to seek' : 'Lyrics'}
              </span>
              {lyrics?.providerName && (
                <span className="text-[11px] font-mono text-white/45 truncate">
                  {lyrics.providerName}
                </span>
              )}
            </div>
            <LyricsStage align="center" hideHeader />
          </div>
        )}
      </div>
    </section>
  );
}

import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { LogOut, Shield, Sliders, Sparkles } from 'lucide-react';
import { GlassActionButton } from '@/components/liquid-glass/glass-action-button';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { toast } from '@/components/liquid-glass/glass-toast';
import { GlassSlider, GlassSwitch } from '@/components/ui/GlassControls';
import { getElectronAPI } from '@/services/electronBridge';
import { useCleflyricStore } from '@/store/useCleflyricStore';
import {
  AmbientLineColorMode,
  AmbientLineStyle,
  AmbientLineVisibility,
  PerformanceMode,
  ThemePreset,
  VisualizerMode,
} from '@/types/cleflyric';
import {
  EDGE_BEAM_GRADIENT,
  HOLLOW_RING_MASK,
  RECOMMENDED_EDGE_LIGHT_DEFAULTS,
  resolveEdgeColors,
  resolveEdgeLightParams,
} from '@/utils/edgeLight';
import { THEME_REGISTRY } from '@/utils/themeRegistry';

const THEME_PALETTE_OPTIONS: Array<{ value: ThemePreset; label: string }> = [
  { value: 'auto', label: 'Auto (Genre & Mood)' },
  { value: 'dynamic', label: 'Dynamic (From Album Artwork)' },
  { value: 'red-black', label: 'Red & Black (Pop / Party)' },
  { value: 'party-prism', label: 'Party Prism (Sky Blue • Pink • Purple)' },
  { value: 'crimson-noir', label: 'Ambient Red & Crimson' },
  { value: 'watercolor-classic', label: 'Watercolor Classic (Warm Paper)' },
  { value: 'midnight-violet', label: 'Midnight Violet' },
  { value: 'deep-obsidian', label: 'Deep Obsidian' },
  { value: 'aurora-blue', label: 'Aurora Blue' },
];

const PERFORMANCE_OPTIONS = [
  { value: 'high', label: 'High (Full Detail • up to 1.5x DPR)' },
  { value: 'balanced', label: 'Balanced (Smooth • up to 1.25x DPR)' },
  { value: 'low', label: 'Low Power (Reduced Detail • up to 1.0x DPR)' },
];

const VISUALIZER_OPTIONS: Array<{ value: VisualizerMode; label: string }> = THEME_REGISTRY.map(
  (theme) => ({ value: theme.id, label: theme.label })
);

const REACTIVITY_OPTIONS = [
  { value: 'dynamic', label: 'Dynamic' },
  { value: 'calm', label: 'Calm Drift' },
];

const FULLSCREEN_HUD_OPTIONS: Array<{ value: 'visible' | 'auto-hide' | 'hidden'; label: string }> = [
  { value: 'visible', label: 'Always Visible' },
  { value: 'auto-hide', label: 'Auto-Hide on Idle' },
  { value: 'hidden', label: 'Always Hidden' },
];

const AMBIENT_VISIBILITY_OPTIONS: Array<{ value: AmbientLineVisibility; label: string }> = [
  { value: 'fullscreen', label: 'Fullscreen Only' },
  { value: 'always', label: 'Always On' },
  { value: 'off', label: 'Off' },
];

const AMBIENT_STYLE_OPTIONS: Array<{ value: AmbientLineStyle; label: string }> = [
  { value: 'mist', label: 'Mist Glow' },
  { value: 'led', label: 'LED Line' },
  { value: 'hybrid', label: 'LED + Mist' },
];

const AMBIENT_COLOR_MODE_OPTIONS: Array<{ value: AmbientLineColorMode; label: string }> = [
  { value: 'song', label: 'Song Palette' },
  { value: 'theme', label: 'Theme Accent' },
  { value: 'white', label: 'Pure White' },
];

export function SettingsPage() {
  const api = getElectronAPI();
  const settings = useCleflyricStore((s) => s.settings);
  const updateSettings = useCleflyricStore((s) => s.updateSettings);
  const connectionStatus = useCleflyricStore((s) => s.connectionStatus);
  const setConnectionStatus = useCleflyricStore((s) => s.setConnectionStatus);
  const ytMusicStatus = useCleflyricStore((s) => s.ytMusicStatus);
  const setYtMusicStatus = useCleflyricStore((s) => s.setYtMusicStatus);
  const windowState = useCleflyricStore((s) => s.windowState);
  const palette = useCleflyricStore((s) => s.palette);
  const lyricOffsetMs = useCleflyricStore((s) => s.lyricOffsetMs);
  const setLyricOffsetMs = useCleflyricStore((s) => s.setLyricOffsetMs);
  const setRoute = useCleflyricStore((s) => s.setRoute);

  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [clientIdDraft, setClientIdDraft] = useState(settings.spotifyClientId);
  const [lyricsUrlDraft, setLyricsUrlDraft] = useState(settings.lyricsProviderUrl);
  const debounceRef = useRef<Record<string, number>>({});
  const clientIdFocusedRef = useRef(false);
  const lyricsUrlFocusedRef = useRef(false);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const flowSpeedRef = useRef(settings.ambientLineFlowSpeed ?? 1.0);

  useEffect(() => {
    flowSpeedRef.current = settings.ambientLineFlowSpeed ?? 1.0;
  }, [settings.ambientLineFlowSpeed]);

  useEffect(() => {
    const el = previewRef.current;
    const vis = settings.ambientLineVisibility ?? 'fullscreen';
    const flow = settings.ambientLineFlow ?? true;
    if (!el || vis === 'off' || !flow || settings.reducedMotion) return;

    let rafId = 0;
    let lastNow = performance.now();
    let angle = 24;
    let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    const tick = (now: number) => {
      rafId = 0;
      if (hidden) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const speedMult = Math.min(2.5, Math.max(0.2, flowSpeedRef.current));
      angle = (angle + 55 * speedMult * dt) % 360;
      el.style.setProperty('--edge-angle', `${angle.toFixed(2)}deg`);
      rafId = requestAnimationFrame(tick);
    };

    const onVis = () => {
      hidden = document.visibilityState === 'hidden';
      if (hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!hidden && !rafId) {
        lastNow = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', onVis);
    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [settings.ambientLineVisibility, settings.ambientLineFlow, settings.reducedMotion]);

  useEffect(() => {
    if (!clientIdFocusedRef.current) {
      setClientIdDraft(settings.spotifyClientId);
    }
  }, [settings.spotifyClientId]);

  useEffect(() => {
    if (!lyricsUrlFocusedRef.current) {
      setLyricsUrlDraft(settings.lyricsProviderUrl);
    }
  }, [settings.lyricsProviderUrl]);

  useEffect(() => {
    const timers = debounceRef.current;
    return () => {
      Object.values(timers).forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const schedulePersist = (key: string, partial: Partial<typeof settings>) => {
    if (debounceRef.current[key]) window.clearTimeout(debounceRef.current[key]);
    debounceRef.current[key] = window.setTimeout(() => {
      delete debounceRef.current[key];
      void updateSettings(partial, { persist: true });
    }, 320);
  };

  const handleDisconnect = async () => {
    if (!api) return;
    const status = await api.spotify.disconnect();
    setConnectionStatus(status);
    toast.info('Spotify disconnected');
  };

  const handleYtDisconnect = async () => {
    if (!api) return;
    const status = await api.ytmusic.disconnect();
    setYtMusicStatus(status);
    toast.info('YouTube Music disconnected');
  };

  const fullscreenHudMode: 'visible' | 'auto-hide' | 'hidden' = settings.autoHideHudInFullscreen
    ? 'auto-hide'
    : settings.hideControlsInFullscreen
      ? 'hidden'
      : 'visible';

  const handleCheckUpdates = async () => {
    if (!api) {
      const msg = `CLEFLYRIC v${windowState.appVersion} is up to date.`;
      setUpdateMsg(msg);
      toast.success('Up to date', { description: msg });
      return;
    }
    const res = await api.system.checkForUpdates();
    setUpdateMsg(res.message);
    toast.info('Update check', { description: res.message });
  };

  return (
    <section className="relative z-10 h-full w-full overflow-x-hidden overflow-y-auto px-4 sm:px-6 lg:px-10 xl:px-16 pt-5 pb-44">
      <div className="mx-auto max-w-3xl space-y-6 pb-8">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.3em] text-violet-glow mb-2">
            Preferences
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">Settings</h1>
        </div>

        {/* Music Sources Card (Spotify + YouTube Music) */}
        <div className="glass-surface rounded-3xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">Music Sources</h3>
              <p className="text-xs text-white/55">
                Spotify:{' '}
                {connectionStatus.connected && connectionStatus.user
                  ? `Connected as ${connectionStatus.user.displayName}`
                  : 'Not connected to Spotify'}
              </p>
            </div>
            {connectionStatus.connected ? (
              <GlassButton
                size="md"
                material="tinted"
                className="bg-rose-600 text-white"
                icon={<LogOut />}
                iconPosition="start"
                onClick={handleDisconnect}
              >
                Disconnect
              </GlassButton>
            ) : (
              <GlassButton
                size="md"
                material="tinted"
                className="bg-violet-600 text-white"
                onClick={() => setRoute('connect')}
              >
                Connect Spotify
              </GlassButton>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-white/90">YouTube Music Session Sync</div>
              <div className="text-xs text-white/50">
                {ytMusicStatus.connected
                  ? ytMusicStatus.accountName
                    ? `Connected as ${ytMusicStatus.accountName}`
                    : 'Connected to YouTube Music session'
                  : 'Not connected to YouTube Music'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {ytMusicStatus.connected ? (
                <>
                  {api && (
                    <GlassButton
                      size="sm"
                      material="clear"
                      onClick={() => void api.ytmusic.openPlayer()}
                    >
                      Open Player
                    </GlassButton>
                  )}
                  <GlassButton
                    size="sm"
                    material="tinted"
                    className="bg-rose-600 text-white"
                    onClick={handleYtDisconnect}
                  >
                    Disconnect
                  </GlassButton>
                </>
              ) : (
                <GlassButton
                  size="sm"
                  material="tinted"
                  className="bg-white/10 text-white border-white/15"
                  onClick={() => setRoute('connect')}
                >
                  Connect
                </GlassButton>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-white/90">
                Auto-launch &amp; Close Spotify
              </div>
              <div className="text-xs text-white/45">
                Opens Spotify in the background with CLEFLYRIC and closes Spotify when CLEFLYRIC exits
              </div>
            </div>
            <GlassSwitch
              ariaLabel="Auto-launch and Close Spotify"
              checked={settings.autoManageSpotify}
              onChange={(checked) => void updateSettings({ autoManageSpotify: checked })}
            />
          </div>

          <div>
            <label htmlFor="spotify-client-id" className="block text-xs text-white/60 mb-1.5">
              Spotify Client ID (optional override)
            </label>
            <input
              id="spotify-client-id"
              type="text"
              value={clientIdDraft}
              onFocus={() => {
                clientIdFocusedRef.current = true;
              }}
              onChange={(e) => {
                const next = e.target.value;
                setClientIdDraft(next);
                void updateSettings({ spotifyClientId: next }, { persist: false });
                schedulePersist('spotifyClientId', { spotifyClientId: next });
              }}
              onBlur={() => {
                clientIdFocusedRef.current = false;
                void updateSettings({ spotifyClientId: clientIdDraft }, { persist: true });
              }}
              placeholder="Set via SPOTIFY_CLIENT_ID in .env or enter here"
              className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:border-violet-electric focus:outline-none transition-colors duration-200"
            />
          </div>
        </div>

        {/* Visual & Theme Preferences */}
        <div className="glass-surface rounded-3xl p-6 space-y-6">
          <div className="flex items-center gap-2 text-white">
            <Sparkles className="h-4 w-4 text-violet-glow" />
            <h3 className="font-display text-lg font-semibold">Visual &amp; Theme Engine</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <GlassSelect
              label="Theme Palette"
              placeholder="Select theme palette"
              className="w-full"
              options={THEME_PALETTE_OPTIONS}
              value={settings.themePreset}
              onValueChange={(val) => {
                if (val) void updateSettings({ themePreset: val as ThemePreset });
              }}
            />
            <GlassSelect
              label="Performance Mode"
              placeholder="Select performance"
              className="w-full"
              options={PERFORMANCE_OPTIONS}
              value={settings.performanceMode}
              onValueChange={(val) => {
                if (val) void updateSettings({ performanceMode: val as PerformanceMode });
              }}
            />
          </div>

          <div className="space-y-5">
            <div className="space-y-2">
              <div className="text-xs font-medium text-white/70">Default Visualizer</div>
              <div>
                <GlassTabs
                  aria-label="Default visualizer"
                  size="sm"
                  wrap
                  value={settings.defaultVisualizer}
                  onValueChange={(val) =>
                    void updateSettings({ defaultVisualizer: val as VisualizerMode })
                  }
                  highlightClassName="bg-violet-600"
                  options={VISUALIZER_OPTIONS}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-white/70">Metadata Motion Reactivity</div>
              <GlassTabs
                aria-label="Metadata motion reactivity"
                size="sm"
                value={settings.metadataReactivity}
                onValueChange={(val) =>
                  void updateSettings({
                    metadataReactivity: val as 'dynamic' | 'calm',
                  })
                }
                highlightClassName="bg-violet-600"
                options={REACTIVITY_OPTIONS}
              />
            </div>
          </div>

          <div className="pt-1">
            <GlassSlider
              label="Animation Intensity"
              min={25}
              max={150}
              step={5}
              value={Math.round(settings.animationIntensity * 100)}
              onChange={(val) =>
                void updateSettings(
                  { animationIntensity: Number((val / 100).toFixed(2)) },
                  { persist: false }
                )
              }
              onCommit={(val) =>
                void updateSettings(
                  { animationIntensity: Number((val / 100).toFixed(2)) },
                  { persist: true }
                )
              }
            />
          </div>

          <div className="space-y-4 pt-3 border-t border-white/[0.08]">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white/90">Reduced Motion</div>
                <div className="text-xs text-white/45">
                  Softens 3D camera motion and page transitions
                </div>
              </div>
              <GlassSwitch
                ariaLabel="Reduced Motion"
                checked={settings.reducedMotion}
                onChange={(checked) => void updateSettings({ reducedMotion: checked })}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white/90">Show Startup Animation</div>
                <div className="text-xs text-white/45">
                  Plays the cinematic CLEFLYRIC intro splash once on launch (click or press any key to skip)
                </div>
              </div>
              <GlassSwitch
                ariaLabel="Show Startup Animation"
                checked={settings.showStartupAnimation}
                onChange={(checked) => void updateSettings({ showStartupAnimation: checked })}
              />
            </div>

            <div className="space-y-2">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white/90">Fullscreen HUD Behavior</div>
                <div className="text-xs text-white/45">
                  Choose whether navigation and controls stay visible, fade out after 3s idle, or stay hidden in fullscreen
                </div>
              </div>
              <GlassTabs
                aria-label="Fullscreen HUD Behavior"
                size="sm"
                className="w-full sm:w-auto"
                value={fullscreenHudMode}
                onValueChange={(val) => {
                  if (val === 'visible') {
                    void updateSettings({
                      autoHideHudInFullscreen: false,
                      hideControlsInFullscreen: false,
                    });
                  } else if (val === 'auto-hide') {
                    void updateSettings({
                      autoHideHudInFullscreen: true,
                      hideControlsInFullscreen: true,
                    });
                  } else {
                    void updateSettings({
                      autoHideHudInFullscreen: false,
                      hideControlsInFullscreen: true,
                    });
                  }
                }}
                highlightClassName="bg-violet-600"
                options={FULLSCREEN_HUD_OPTIONS}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white/90">
                  Span Fullscreen Across All Monitors
                </div>
                <div className="text-xs text-white/45">
                  Spread visualizers and constellation lyrics across all connected displays ({windowState.displayCount ?? 1} detected)
                </div>
              </div>
              <GlassSwitch
                ariaLabel="Span Fullscreen Across All Monitors"
                checked={settings.spanAllMonitors}
                onChange={(checked) => void updateSettings({ spanAllMonitors: checked })}
              />
            </div>
          </div>
        </div>

        <div className="glass-surface rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">Lyric Sync</h3>
              <p className="text-xs text-white/55">
                Apply the same timing adjustment to every lyric stage.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLyricOffsetMs(0)}
              className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 font-mono text-xs tabular-nums text-white/75 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Reset lyric sync offset"
            >
              {lyricOffsetMs >= 0 ? '+' : ''}{lyricOffsetMs}ms · Reset
            </button>
          </div>
          <GlassSlider
            label="Lyric offset"
            min={-2000}
            max={2000}
            step={50}
            value={lyricOffsetMs}
            onChange={setLyricOffsetMs}
          />
        </div>

        {/* Ambient Edge Light (Mist vs LED Line) */}
        <div className="glass-surface rounded-3xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">Ambient Edge Light</h3>
              <p className="text-xs text-white/55">
                Customize the perimeter aura as a soft light mist, a crisp LED strip, or both combined.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void updateSettings(RECOMMENDED_EDGE_LIGHT_DEFAULTS, { persist: true })}
              className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Reset ambient edge light defaults"
            >
              Reset
            </button>
          </div>

          {/* Live Mini-Preview */}
          {(() => {
            const pStyle = settings.ambientLineStyle ?? 'hybrid';
            const pVis = settings.ambientLineVisibility ?? 'fullscreen';
            const pThick = Math.min(24, Math.max(1, settings.ambientLineThickness ?? 3));
            const pInt = Math.min(1.5, Math.max(0.25, settings.ambientLineIntensity ?? 1.0));
            const pGlow = Math.min(1.5, Math.max(0, settings.ambientLineGlow ?? 0.8));
            const pColorMode = settings.ambientLineColorMode ?? 'song';
            const pParams = resolveEdgeLightParams({
              style: pStyle,
              thickness: pThick,
              intensity: pInt,
              glow: pGlow,
              performanceMode: settings.performanceMode,
            });
            const showLed = pVis !== 'off' && pParams.showLed;
            const showMist = pVis !== 'off' && pParams.showMist;
            const previewThick = Number(Math.max(1, Math.min(8, pParams.ledPaddingPx * 0.8)).toFixed(1));
            const previewBlurPx = Math.max(5, Math.round(pParams.mistBlurPx * 0.62));
            const previewMistInset = Math.round(pParams.mistInsetPx * 0.5);
            const previewMistPad = Math.max(8, Math.round(pParams.mistPaddingPx * 0.58));
            const { primary: c1, accent: c2 } = resolveEdgeColors({
              colorMode: pColorMode,
              palette,
              themePreset: settings.themePreset,
            });
            const displayThick =
              pStyle === 'mist'
                ? Math.round(pThick)
                : Number(Math.min(10, Math.max(1, pThick)).toFixed(1));
            return (
              <div
                ref={previewRef}
                className="relative h-28 w-full overflow-hidden rounded-2xl border border-white/10 bg-[#05050a] flex items-center justify-center"
                style={
                  {
                    '--edge-angle': '24deg',
                    '--edge-c1': `rgb(${c1.join(', ')})`,
                    '--edge-c2': `rgb(${c2.join(', ')})`,
                    '--edge-intensity': Math.min(1, pParams.baseIntensity).toFixed(3),
                  } as CSSProperties
                }
              >
                {showMist && (
                  <div
                    className="pointer-events-none absolute inset-0 rounded-2xl"
                    style={{
                      filter: `blur(${previewBlurPx}px)`,
                      opacity: `calc(var(--edge-intensity) * ${pParams.mistOpacityFactor.toFixed(3)})`,
                      mixBlendMode: 'screen',
                    }}
                  >
                    <div
                      style={{
                        position: 'absolute',
                        inset: `${previewMistInset}px`,
                        padding: `${previewMistPad}px`,
                        borderRadius: 'inherit',
                        background: EDGE_BEAM_GRADIENT,
                        ...HOLLOW_RING_MASK,
                      }}
                    />
                  </div>
                )}
                {showLed && (
                  <div
                    className="pointer-events-none absolute inset-0 rounded-2xl"
                    style={{
                      padding: `${previewThick}px`,
                      background: EDGE_BEAM_GRADIENT,
                      ...HOLLOW_RING_MASK,
                      opacity: 'var(--edge-intensity)',
                    }}
                  />
                )}
                <span className="relative z-10 text-xs font-medium tracking-wider uppercase text-white/60">
                  {pVis === 'off'
                    ? 'Ambient Edge Light Off'
                    : `${pStyle === 'led' ? 'LED Line' : pStyle === 'hybrid' ? 'LED + Mist' : 'Mist Glow'} • ${displayThick}px`}
                </span>
              </div>
            );
          })()}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-medium text-white/70">Visibility</div>
              <GlassTabs
                aria-label="Ambient edge light visibility"
                size="sm"
                wrap
                value={settings.ambientLineVisibility ?? 'fullscreen'}
                onValueChange={(val) =>
                  void updateSettings({ ambientLineVisibility: val as AmbientLineVisibility })
                }
                highlightClassName="bg-violet-600"
                options={AMBIENT_VISIBILITY_OPTIONS}
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-white/70">Edge Light Style</div>
              <GlassTabs
                aria-label="Ambient edge light style"
                size="sm"
                wrap
                value={settings.ambientLineStyle ?? 'hybrid'}
                onValueChange={(val) => {
                  const nextStyle = val as AmbientLineStyle;
                  const patch: Partial<typeof settings> = { ambientLineStyle: nextStyle };
                  if (
                    (nextStyle === 'led' || nextStyle === 'hybrid') &&
                    (settings.ambientLineThickness ?? 3) > 10
                  ) {
                    patch.ambientLineThickness = 3;
                  }
                  void updateSettings(patch);
                }}
                highlightClassName="bg-violet-600"
                options={AMBIENT_STYLE_OPTIONS}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-white/70">Color Mode</div>
            <GlassTabs
              aria-label="Ambient edge light color mode"
              size="sm"
              wrap
              value={settings.ambientLineColorMode ?? 'song'}
              onValueChange={(val) =>
                void updateSettings({ ambientLineColorMode: val as AmbientLineColorMode })
              }
              highlightClassName="bg-violet-600"
              options={AMBIENT_COLOR_MODE_OPTIONS}
            />
          </div>

          <div className="space-y-4 pt-1">
            {(settings.ambientLineStyle ?? 'hybrid') === 'mist' ? (
              <GlassSlider
                label="Glow Width (px)"
                min={1}
                max={24}
                step={1}
                unit="px"
                value={Math.round(Math.min(24, Math.max(1, settings.ambientLineThickness ?? 3)))}
                onChange={(val) =>
                  void updateSettings({ ambientLineThickness: Math.round(val) }, { persist: false })
                }
                onCommit={(val) =>
                  void updateSettings({ ambientLineThickness: Math.round(val) }, { persist: true })
                }
              />
            ) : (
              <GlassSlider
                label="Line Thickness (px)"
                min={1}
                max={10}
                step={0.5}
                unit="px"
                value={Math.min(10, Math.max(1, settings.ambientLineThickness ?? 3))}
                onChange={(val) =>
                  void updateSettings(
                    { ambientLineThickness: Number(val.toFixed(1)) },
                    { persist: false }
                  )
                }
                onCommit={(val) =>
                  void updateSettings(
                    { ambientLineThickness: Number(val.toFixed(1)) },
                    { persist: true }
                  )
                }
              />
            )}

            <GlassSlider
              label="Brightness / Intensity (%)"
              min={25}
              max={150}
              step={5}
              unit="%"
              value={Math.round((settings.ambientLineIntensity ?? 1.0) * 100)}
              onChange={(val) =>
                void updateSettings(
                  { ambientLineIntensity: Number((val / 100).toFixed(2)) },
                  { persist: false }
                )
              }
              onCommit={(val) =>
                void updateSettings(
                  { ambientLineIntensity: Number((val / 100).toFixed(2)) },
                  { persist: true }
                )
              }
            />

            <GlassSlider
              label="Glow Spread (%)"
              min={0}
              max={150}
              step={5}
              unit="%"
              value={Math.round((settings.ambientLineGlow ?? 0.8) * 100)}
              onChange={(val) =>
                void updateSettings(
                  { ambientLineGlow: Number((val / 100).toFixed(2)) },
                  { persist: false }
                )
              }
              onCommit={(val) =>
                void updateSettings(
                  { ambientLineGlow: Number((val / 100).toFixed(2)) },
                  { persist: true }
                )
              }
            />
          </div>

          <div className="space-y-4 pt-2 border-t border-white/[0.08]">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white/90">Color Chase Flow</div>
                <div className="text-xs text-white/45">
                  Smoothly rotates palette colors around the LED strip perimeter
                </div>
              </div>
              <GlassSwitch
                ariaLabel="Color Chase Flow"
                checked={settings.ambientLineFlow ?? true}
                onChange={(checked) => void updateSettings({ ambientLineFlow: checked })}
              />
            </div>

            {(settings.ambientLineFlow ?? true) && (
              <GlassSlider
                label="Flow Speed"
                min={0.2}
                max={2.5}
                step={0.1}
                value={settings.ambientLineFlowSpeed ?? 1.0}
                formatValue={(v) => `${v.toFixed(1)}x`}
                onChange={(val) =>
                  void updateSettings(
                    { ambientLineFlowSpeed: Number(val.toFixed(1)) },
                    { persist: false }
                  )
                }
                onCommit={(val) =>
                  void updateSettings(
                    { ambientLineFlowSpeed: Number(val.toFixed(1)) },
                    { persist: true }
                  )
                }
              />
            )}

            <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.08]">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white/90">Beat Sync</div>
                <div className="text-xs text-white/45">
                  Surges beam speed and bloom flares on kick and bass hits
                </div>
              </div>
              <GlassSwitch
                ariaLabel="Ambient Edge Light Beat Sync"
                checked={settings.ambientLineBeatSync ?? true}
                onChange={(checked) => void updateSettings({ ambientLineBeatSync: checked })}
              />
            </div>
          </div>
        </div>

        {/* Licensed Lyrics Provider */}
        <div className="glass-surface rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-white">
            <Sliders className="h-4 w-4 text-violet-glow" />
            <h3 className="font-display text-lg font-semibold">Licensed Lyrics Integration</h3>
          </div>
          <p className="text-xs text-white/55 leading-relaxed">
            CLEFLYRIC never scrapes unauthorized lyrics. Enable a properly licensed lyrics API
            endpoint below for live Spotify and YouTube Music tracks.
          </p>

          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-white/90">
                Enable Licensed Lyrics Provider
              </div>
              <div className="text-xs text-white/45">
                Syncs live vocal timestamps from your configured endpoint
              </div>
            </div>
            <GlassSwitch
              ariaLabel="Enable Licensed Lyrics Provider"
              checked={settings.enableLicensedLyrics}
              onChange={(checked) => void updateSettings({ enableLicensedLyrics: checked })}
            />
          </div>

          <div>
            <label htmlFor="lyrics-provider-url" className="block text-xs text-white/60 mb-1.5">
              Licensed Lyrics API URL
            </label>
            <input
              id="lyrics-provider-url"
              type="url"
              value={lyricsUrlDraft}
              onFocus={() => {
                lyricsUrlFocusedRef.current = true;
              }}
              onChange={(e) => {
                const next = e.target.value;
                setLyricsUrlDraft(next);
                void updateSettings({ lyricsProviderUrl: next }, { persist: false });
                schedulePersist('lyricsProviderUrl', { lyricsProviderUrl: next });
              }}
              onBlur={() => {
                lyricsUrlFocusedRef.current = false;
                void updateSettings({ lyricsProviderUrl: lyricsUrlDraft }, { persist: true });
              }}
              placeholder="https://your-licensed-lyrics-endpoint.example/get"
              className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:border-violet-electric focus:outline-none transition-colors duration-200"
            />
          </div>
        </div>

        {/* Application Info */}
        <div className="glass-surface rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Shield className="h-5 w-5 text-violet-glow shrink-0" />
            <div>
              <div className="text-sm font-semibold text-white">
                CLEFLYRIC Desktop v{windowState.appVersion}
              </div>
              <div className="text-xs text-white/50">
                Platform: {windowState.platform} &bull; Context Isolation Enabled
              </div>
            </div>
          </div>

          <GlassActionButton
            aria-label="Check for Updates"
            size="md"
            material="tinted"
            className="bg-neutral-900 text-white"
            pendingLabel="Checking"
            successLabel="Up to date"
            resetAfter={3000}
            onAction={handleCheckUpdates}
          >
            Check for Updates
          </GlassActionButton>

          {updateMsg && (
            <p className="w-full text-xs text-violet-glow/90 pt-1">{updateMsg}</p>
          )}
        </div>
      </div>
    </section>
  );
}

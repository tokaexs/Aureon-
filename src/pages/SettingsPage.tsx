import { useEffect, useRef, useState } from 'react';
import { LogOut, Shield, Sliders, Sparkles } from 'lucide-react';
import { GlassActionButton } from '@/components/liquid-glass/glass-action-button';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { toast } from '@/components/liquid-glass/glass-toast';
import { GlassSlider, GlassSwitch } from '@/components/ui/GlassControls';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { AmbientLineStyle, AmbientLineVisibility, PerformanceMode, ThemePreset, VisualizerMode } from '@/types/sonora';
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

export function SettingsPage() {
  const api = getElectronAPI();
  const settings = useSonoraStore((s) => s.settings);
  const updateSettings = useSonoraStore((s) => s.updateSettings);
  const connectionStatus = useSonoraStore((s) => s.connectionStatus);
  const setConnectionStatus = useSonoraStore((s) => s.setConnectionStatus);
  const windowState = useSonoraStore((s) => s.windowState);
  const palette = useSonoraStore((s) => s.palette);
  const lyricOffsetMs = useSonoraStore((s) => s.lyricOffsetMs);
  const setLyricOffsetMs = useSonoraStore((s) => s.setLyricOffsetMs);
  const setRoute = useSonoraStore((s) => s.setRoute);

  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [clientIdDraft, setClientIdDraft] = useState(settings.spotifyClientId);
  const [lyricsUrlDraft, setLyricsUrlDraft] = useState(settings.lyricsProviderUrl);
  const debounceRef = useRef<Record<string, number>>({});

  useEffect(() => {
    setClientIdDraft(settings.spotifyClientId);
  }, [settings.spotifyClientId]);

  useEffect(() => {
    setLyricsUrlDraft(settings.lyricsProviderUrl);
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

  const handleCheckUpdates = async () => {
    if (!api) {
      const msg = `AUREON v${windowState.appVersion} is up to date.`;
      setUpdateMsg(msg);
      toast.success('Up to date', { description: msg });
      return;
    }
    const res = await api.system.checkForUpdates();
    setUpdateMsg(res.message);
    toast.info('Update check', { description: res.message });
  };

  return (
    <section className="relative z-10 h-full w-full overflow-y-auto px-4 sm:px-6 lg:px-10 xl:px-16 pt-5 pb-44">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.3em] text-violet-glow mb-2">
            Preferences
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">Settings</h1>
        </div>

        {/* Spotify Account Card */}
        <div className="glass-surface rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">Spotify Account</h3>
              <p className="text-xs text-white/55">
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

          <div className="flex items-center justify-between gap-4 border-t border-white/10 pt-4">
            <div className="min-w-0">
              <div className="text-sm font-medium text-white/90">
                Auto-launch &amp; Close Spotify
              </div>
              <div className="text-xs text-white/45">
                Opens Spotify in the background with AUREON and closes Spotify when AUREON exits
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
              onChange={(e) => {
                const next = e.target.value;
                setClientIdDraft(next);
                void updateSettings({ spotifyClientId: next }, { persist: false });
                schedulePersist('spotifyClientId', { spotifyClientId: next });
              }}
              onBlur={() => void updateSettings({ spotifyClientId: clientIdDraft }, { persist: true })}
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
                <div className="text-sm font-medium text-white/90">Auto-hide HUD in Fullscreen</div>
                <div className="text-xs text-white/45">
                  Fades chrome away after 3 seconds of pointer inactivity
                </div>
              </div>
              <GlassSwitch
                ariaLabel="Auto-hide HUD in Fullscreen"
                checked={settings.autoHideHudInFullscreen}
                onChange={(checked) => void updateSettings({ autoHideHudInFullscreen: checked })}
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-white/90">
                  Hide Navigation &amp; Controls in Fullscreen
                </div>
                <div className="text-xs text-white/45">
                  Pure edge-to-edge visualizer stage when fullscreen is active
                </div>
              </div>
              <GlassSwitch
                ariaLabel="Hide Navigation and Controls in Fullscreen"
                checked={settings.hideControlsInFullscreen}
                onChange={(checked) => void updateSettings({ hideControlsInFullscreen: checked })}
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
          </div>

          {/* Live Mini-Preview */}
          {(() => {
            const pStyle = settings.ambientLineStyle ?? 'mist';
            const pVis = settings.ambientLineVisibility ?? 'fullscreen';
            const pThick = Math.min(24, Math.max(1, settings.ambientLineThickness ?? 4));
            const pInt = Math.min(1.5, Math.max(0.25, settings.ambientLineIntensity ?? 1.0));
            const pGlow = Math.min(1.5, Math.max(0, settings.ambientLineGlow ?? 0.85));
            const showMist = pVis !== 'off' && (pStyle === 'mist' || pStyle === 'hybrid');
            const showLed = pVis !== 'off' && (pStyle === 'led' || pStyle === 'hybrid');
            const previewThick = Math.max(1, Math.min(12, Math.round(pThick * 0.65)));
            return (
              <div className="relative h-28 w-full overflow-hidden rounded-2xl border border-white/10 bg-[#05050a] flex items-center justify-center">
                {showMist && (
                  <div
                    className="pointer-events-none absolute -inset-2"
                    style={{
                      opacity: Math.min(1, 0.52 * pInt * (pStyle === 'hybrid' ? 0.65 : 1)),
                      background: [
                        `radial-gradient(ellipse 48% 36% at 12% 0%, ${palette.primary}99 0%, transparent 72%)`,
                        `radial-gradient(ellipse 48% 36% at 88% 100%, ${palette.accent}88 0%, transparent 72%)`,
                        `radial-gradient(ellipse 32% 62% at 0% 72%, ${palette.secondary}77 0%, transparent 72%)`,
                        `radial-gradient(ellipse 32% 62% at 100% 28%, ${palette.primary}77 0%, transparent 72%)`,
                      ].join(', '),
                    }}
                  />
                )}
                {pVis !== 'off' && pGlow > 0.01 && (
                  <div
                    className="pointer-events-none absolute inset-0 rounded-2xl"
                    style={{
                      opacity: Math.min(1, 0.55 * pInt * Math.min(1.25, pGlow)),
                      boxShadow: `inset 0 0 ${Math.round(8 + pGlow * 28)}px ${palette.primary}88, inset 0 0 ${Math.round(14 + pGlow * 42)}px ${palette.accent}55`,
                    }}
                  />
                )}
                {showLed && (
                  <div
                    className="pointer-events-none absolute inset-0 rounded-2xl"
                    style={{
                      padding: `${previewThick}px`,
                      opacity: Math.min(1, 0.85 * pInt),
                      background: `conic-gradient(from 125deg, ${palette.primary}, ${palette.accent}, ${palette.secondary}, ${palette.primary})`,
                      WebkitMask:
                        'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
                      WebkitMaskComposite: 'xor',
                      mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
                      maskComposite: 'exclude',
                    }}
                  />
                )}
                <span className="relative z-10 text-xs font-medium tracking-wider uppercase text-white/60">
                  {pVis === 'off'
                    ? 'Ambient Edge Light Off'
                    : `${pStyle === 'led' ? 'LED Line' : pStyle === 'hybrid' ? 'LED + Mist' : 'Mist Glow'} • ${pThick}px`}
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
                value={settings.ambientLineStyle ?? 'mist'}
                onValueChange={(val) =>
                  void updateSettings({ ambientLineStyle: val as AmbientLineStyle })
                }
                highlightClassName="bg-violet-600"
                options={AMBIENT_STYLE_OPTIONS}
              />
            </div>
          </div>

          <div className="space-y-4 pt-1">
            <GlassSlider
              label="Line Thickness (px)"
              min={1}
              max={24}
              step={1}
              value={settings.ambientLineThickness ?? 4}
              onChange={(val) =>
                void updateSettings({ ambientLineThickness: Math.round(val) }, { persist: false })
              }
              onCommit={(val) =>
                void updateSettings({ ambientLineThickness: Math.round(val) }, { persist: true })
              }
            />

            <GlassSlider
              label="Brightness / Intensity (%)"
              min={25}
              max={150}
              step={5}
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
              value={Math.round((settings.ambientLineGlow ?? 0.85) * 100)}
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

          <div className="flex items-center justify-between gap-4 pt-2 border-t border-white/[0.08]">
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
        </div>

        {/* Licensed Lyrics Provider */}
        <div className="glass-surface rounded-3xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-white">
            <Sliders className="h-4 w-4 text-violet-glow" />
            <h3 className="font-display text-lg font-semibold">Licensed Lyrics Integration</h3>
          </div>
          <p className="text-xs text-white/55 leading-relaxed">
            AUREON never scrapes unauthorized lyrics. Enable a properly licensed lyrics API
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
              onChange={(e) => {
                const next = e.target.value;
                setLyricsUrlDraft(next);
                void updateSettings({ lyricsProviderUrl: next }, { persist: false });
                schedulePersist('lyricsProviderUrl', { lyricsProviderUrl: next });
              }}
              onBlur={() => void updateSettings({ lyricsProviderUrl: lyricsUrlDraft }, { persist: true })}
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
                AUREON Desktop v{windowState.appVersion}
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

import { useState } from 'react';
import { LogOut, Shield, Sliders, Sparkles } from 'lucide-react';
import {
  GlassActionButton,
  GlassButton,
  GlassTabs,
} from '@/components/liquid-glass';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { toast } from '@/components/liquid-glass/glass-toast';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { PerformanceMode, ThemePreset, VisualizerMode } from '@/types/sonora';

const THEME_OPTIONS = [
  { value: 'crimson-noir', label: 'Ambient Red & Crimson' },
  { value: 'dynamic', label: 'Dynamic (From Album Artwork)' },
  { value: 'midnight-violet', label: 'Midnight Violet' },
  { value: 'deep-obsidian', label: 'Deep Obsidian' },
  { value: 'aurora-blue', label: 'Aurora Blue' },
];

const PERFORMANCE_OPTIONS = [
  { value: 'high', label: 'High (Full Detail & 1.25x DPR)' },
  { value: 'balanced', label: 'Balanced (1.15x DPR)' },
  { value: 'low', label: 'Low Power (Reduced Particles)' },
];

const VISUALIZER_OPTIONS: Array<{ value: VisualizerMode; label: string }> = [
  { value: 'ambient', label: 'Ambient' },
  { value: 'party', label: 'Party' },
  { value: 'lyrics', label: 'Lyrics' },
  { value: 'star', label: 'Star' },
  { value: 'universe', label: '3D' },
];

const REACTIVITY_OPTIONS = [
  { value: 'dynamic', label: 'Dynamic' },
  { value: 'calm', label: 'Calm Drift' },
];

export function SettingsPage() {
  const api = getElectronAPI();
  const settings = useSonoraStore((s) => s.settings);
  const updateSettings = useSonoraStore((s) => s.updateSettings);
  const connectionStatus = useSonoraStore((s) => s.connectionStatus);
  const setConnectionStatus = useSonoraStore((s) => s.setConnectionStatus);
  const windowState = useSonoraStore((s) => s.windowState);
  const setRoute = useSonoraStore((s) => s.setRoute);

  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  const handleDisconnect = async () => {
    if (!api) return;
    const status = await api.spotify.disconnect();
    setConnectionStatus(status);
    toast.info('Spotify disconnected');
  };

  const handleCheckUpdates = async () => {
    if (!api) {
      const msg = `SONORA v${windowState.appVersion} is up to date.`;
      setUpdateMsg(msg);
      toast.success('Up to date', { description: msg });
      return;
    }
    const res = await api.system.checkForUpdates();
    setUpdateMsg(res.message);
    toast.info('Update check', { description: res.message });
  };

  return (
    <section className="relative z-10 h-full w-full overflow-y-auto px-6 md:px-20 pt-8 pb-36">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.3em] text-violet-glow mb-2">
            Preferences
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">Settings</h2>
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

          <div>
            <label className="block text-xs text-white/60 mb-1.5">
              Spotify Client ID (optional override)
            </label>
            <input
              type="text"
              value={settings.spotifyClientId}
              onChange={(e) => void updateSettings({ spotifyClientId: e.target.value })}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <GlassSelect
              label="Theme Palette"
              placeholder="Select palette"
              className="w-full"
              options={THEME_OPTIONS}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2">
              <div className="text-xs font-medium text-white/65">Default Visualizer</div>
              <GlassTabs
                aria-label="Default visualizer"
                size="md"
                value={settings.defaultVisualizer}
                onValueChange={(val) =>
                  void updateSettings({ defaultVisualizer: val as VisualizerMode })
                }
                highlightClassName="bg-violet-500/85"
                options={VISUALIZER_OPTIONS}
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-white/65">Metadata Motion Reactivity</div>
              <GlassTabs
                aria-label="Metadata motion reactivity"
                size="md"
                value={settings.metadataReactivity}
                onValueChange={(val) =>
                  void updateSettings({
                    metadataReactivity: val as 'dynamic' | 'calm',
                  })
                }
                highlightClassName="bg-violet-500/85"
                options={REACTIVITY_OPTIONS}
              />
            </div>
          </div>

          <div className="pt-1">
            <RangeSlider
              label="Animation Intensity"
              min={25}
              max={150}
              step={5}
              size="md"
              theme="dark"
              color="#8B5CF6"
              value={Math.round(settings.animationIntensity * 100)}
              onChange={(val) =>
                void updateSettings({ animationIntensity: Number((val / 100).toFixed(2)) })
              }
            />
          </div>

          <div className="space-y-4 pt-2 border-t border-white/[0.08]">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-white/90">Reduced Motion</div>
                <div className="text-xs text-white/45">
                  Softens 3D camera motion and page transitions
                </div>
              </div>
              <Switch
                label=""
                size="md"
                theme="dark"
                color="#8B5CF6"
                checked={settings.reducedMotion}
                onChange={(checked) => void updateSettings({ reducedMotion: checked })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-white/90">Auto-hide HUD in Fullscreen</div>
                <div className="text-xs text-white/45">
                  Fades chrome away after 3 seconds of pointer inactivity
                </div>
              </div>
              <Switch
                label=""
                size="md"
                theme="dark"
                color="#8B5CF6"
                checked={settings.autoHideHudInFullscreen}
                onChange={(checked) => void updateSettings({ autoHideHudInFullscreen: checked })}
              />
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-white/90">
                  Hide Navigation &amp; Controls in Fullscreen
                </div>
                <div className="text-xs text-white/45">
                  Pure edge-to-edge visualizer stage when fullscreen is active
                </div>
              </div>
              <Switch
                label=""
                size="md"
                theme="dark"
                color="#8B5CF6"
                checked={settings.hideControlsInFullscreen}
                onChange={(checked) => void updateSettings({ hideControlsInFullscreen: checked })}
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
            SONORA never scrapes unauthorized lyrics. Enable a properly licensed lyrics API
            endpoint below for live Spotify tracks, or enjoy clearly labeled mock lyrics in Demo
            Mode.
          </p>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium text-white/90">
                Enable Licensed Lyrics Provider
              </div>
              <div className="text-xs text-white/45">
                Syncs live vocal timestamps from your configured endpoint
              </div>
            </div>
            <Switch
              label=""
              size="md"
              theme="dark"
              color="#8B5CF6"
              checked={settings.enableLicensedLyrics}
              onChange={(checked) => void updateSettings({ enableLicensedLyrics: checked })}
            />
          </div>

          <div>
            <label className="block text-xs text-white/60 mb-1.5">
              Licensed Lyrics API URL
            </label>
            <input
              type="url"
              value={settings.lyricsProviderUrl}
              onChange={(e) => void updateSettings({ lyricsProviderUrl: e.target.value })}
              placeholder="https://your-licensed-lyrics-endpoint.example/get"
              className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:border-violet-electric focus:outline-none transition-colors duration-200"
            />
          </div>
        </div>

        {/* Application Info */}
        <div className="glass-surface rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Shield className="h-5 w-5 text-violet-glow" />
            <div>
              <div className="text-sm font-semibold text-white">
                SONORA Desktop v{windowState.appVersion}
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

import { useState } from 'react';
import { LogOut, RefreshCw, Shield, Sliders, Sparkles } from 'lucide-react';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';
import { PerformanceMode, ThemePreset, VisualizerMode } from '@/types/sonora';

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
  };

  const handleCheckUpdates = async () => {
    if (!api) return;
    const res = await api.system.checkForUpdates();
    setUpdateMsg(res.message);
  };

  return (
    <section className="relative z-10 h-full w-full overflow-y-auto px-6 md:px-24 pt-16 pb-36">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.3em] text-violet-glow mb-2">
            Preferences
          </p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">Settings</h2>
        </div>

        {/* Spotify Account Card */}
        <div className="glass-surface rounded-3xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-semibold text-white">Spotify Account</h3>
              <p className="text-xs text-white/55">
                {connectionStatus.connected && connectionStatus.user
                  ? `Connected as ${connectionStatus.user.displayName}`
                  : 'Not connected to Spotify'}
              </p>
            </div>
            {connectionStatus.connected ? (
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setRoute('connect')}
                className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-void hover:scale-[1.02] transition"
              >
                Connect Spotify
              </button>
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
              className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:border-violet-electric focus:outline-none"
            />
          </div>
        </div>

        {/* Visual & Theme Preferences */}
        <div className="glass-surface rounded-3xl p-6 space-y-5">
          <div className="flex items-center gap-2 text-white">
            <Sparkles className="h-4 w-4 text-violet-glow" />
            <h3 className="font-display text-lg font-semibold">Visual &amp; Theme Engine</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-white/60 mb-1.5">Theme Palette</label>
              <select
                value={settings.themePreset}
                onChange={(e) => void updateSettings({ themePreset: e.target.value as ThemePreset })}
                className="w-full rounded-xl border border-white/12 bg-[#0c0c16] px-3.5 py-2.5 text-sm text-white focus:border-violet-electric focus:outline-none"
              >
                <option value="crimson-noir">Ambient Red &amp; Crimson</option>
                <option value="dynamic">Dynamic (From Album Artwork)</option>
                <option value="midnight-violet">Midnight Violet</option>
                <option value="deep-obsidian">Deep Obsidian</option>
                <option value="aurora-blue">Aurora Blue</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-white/60 mb-1.5">Default Visualizer</label>
              <select
                value={settings.defaultVisualizer}
                onChange={(e) =>
                  void updateSettings({ defaultVisualizer: e.target.value as VisualizerMode })
                }
                className="w-full rounded-xl border border-white/12 bg-[#0c0c16] px-3.5 py-2.5 text-sm text-white focus:border-violet-electric focus:outline-none"
              >
                <option value="ambient">Ambient</option>
                <option value="party">Party</option>
                <option value="lyrics">Lyrics</option>
                <option value="universe">3D Universe</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-white/60">Animation Intensity</span>
              <span className="font-mono text-violet-glow">
                {Math.round(settings.animationIntensity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.25}
              max={1.5}
              step={0.05}
              value={settings.animationIntensity}
              onChange={(e) =>
                void updateSettings({ animationIntensity: Number(e.target.value) })
              }
              className="w-full accent-violet-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-white/60 mb-1.5">Performance Mode</label>
              <select
                value={settings.performanceMode}
                onChange={(e) =>
                  void updateSettings({ performanceMode: e.target.value as PerformanceMode })
                }
                className="w-full rounded-xl border border-white/12 bg-[#0c0c16] px-3.5 py-2.5 text-sm text-white focus:border-violet-electric focus:outline-none"
              >
                <option value="high">High (Full Bloom &amp; 2x DPR)</option>
                <option value="balanced">Balanced (Bloom &amp; 1.5x DPR)</option>
                <option value="low">Low Performance (No Post-Processing)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-white/60 mb-1.5">
                Metadata Motion Reactivity
              </label>
              <select
                value={settings.metadataReactivity}
                onChange={(e) =>
                  void updateSettings({
                    metadataReactivity: e.target.value as 'dynamic' | 'calm',
                  })
                }
                className="w-full rounded-xl border border-white/12 bg-[#0c0c16] px-3.5 py-2.5 text-sm text-white focus:border-violet-electric focus:outline-none"
              >
                <option value="dynamic">Dynamic (Playback State &amp; Artwork)</option>
                <option value="calm">Calm Drift (Minimal Reactivity)</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-sm text-white/80">Reduced Motion</span>
              <input
                type="checkbox"
                checked={settings.reducedMotion}
                onChange={(e) => void updateSettings({ reducedMotion: e.target.checked })}
                className="h-4 w-4 accent-violet-500"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-sm text-white/80">Auto-hide HUD in Fullscreen</span>
              <input
                type="checkbox"
                checked={settings.autoHideHudInFullscreen}
                onChange={(e) =>
                  void updateSettings({ autoHideHudInFullscreen: e.target.checked })
                }
                className="h-4 w-4 accent-violet-500"
              />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-sm text-white/80">Hide Navigation &amp; Controls in Fullscreen</span>
              <input
                type="checkbox"
                checked={settings.hideControlsInFullscreen}
                onChange={(e) =>
                  void updateSettings({ hideControlsInFullscreen: e.target.checked })
                }
                className="h-4 w-4 accent-violet-500"
              />
            </label>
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

          <label className="flex items-center justify-between cursor-pointer">
            <span className="text-sm text-white/80">Enable Licensed Lyrics Provider</span>
            <input
              type="checkbox"
              checked={settings.enableLicensedLyrics}
              onChange={(e) => void updateSettings({ enableLicensedLyrics: e.target.checked })}
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          <div>
            <label className="block text-xs text-white/60 mb-1.5">
              Licensed Lyrics API URL
            </label>
            <input
              type="url"
              value={settings.lyricsProviderUrl}
              onChange={(e) => void updateSettings({ lyricsProviderUrl: e.target.value })}
              placeholder="https://your-licensed-lyrics-endpoint.example/get"
              className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-white/30 focus:border-violet-electric focus:outline-none"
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

          <button
            type="button"
            onClick={handleCheckUpdates}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:bg-white/10 transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Check for Updates
          </button>

          {updateMsg && (
            <p className="w-full text-xs text-violet-glow/90 pt-1">{updateMsg}</p>
          )}
        </div>
      </div>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, ExternalLink, LogOut, Music2, ShieldCheck, Wifi } from 'lucide-react';
import { GlassActionButton } from '@/components/liquid-glass/glass-action-button';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { toast } from '@/components/liquid-glass/glass-toast';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';

interface ConnectSpotifyPageProps {
  onConnected: () => void;
}

export function ConnectSpotifyPage({ onConnected }: ConnectSpotifyPageProps) {
  const api = getElectronAPI();
  const activeProvider = useSonoraStore((s) => s.activeProvider);
  const setActiveProvider = useSonoraStore((s) => s.setActiveProvider);
  const connectionStatus = useSonoraStore((s) => s.connectionStatus);
  const setConnectionStatus = useSonoraStore((s) => s.setConnectionStatus);
  const ytMusicStatus = useSonoraStore((s) => s.ytMusicStatus);
  const setYtMusicStatus = useSonoraStore((s) => s.setYtMusicStatus);
  const settings = useSonoraStore((s) => s.settings);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const enterDemoMode = useSonoraStore((s) => s.enterDemoMode);
  const exitDemoMode = useSonoraStore((s) => s.exitDemoMode);

  const [selectedTab, setSelectedTab] = useState<'spotify' | 'ytmusic'>(activeProvider);
  const [clientIdInput, setClientIdInput] = useState(settings.spotifyClientId || '');
  const [error, setError] = useState<string | null>(connectionStatus.error);

  useEffect(() => {
    if (settings.spotifyClientId && !clientIdInput) {
      setClientIdInput(settings.spotifyClientId);
    }
  }, [settings.spotifyClientId, clientIdInput]);

  const handleConnect = async () => {
    if (!api) {
      const msg = 'Electron IPC bridge is unavailable in browser preview.';
      setError(msg);
      toast.error('Desktop bridge required', { description: msg });
      throw new Error(msg);
    }
    setError(null);
    const status = await api.spotify.connect(clientIdInput.trim() || undefined);
    setConnectionStatus(status);
    if (status.connected) {
      setActiveProvider('spotify');
      exitDemoMode();
      onConnected();
      toast.success('Spotify connected');
      setRoute('now-playing');
    } else {
      const msg = status.error || 'Spotify authentication failed.';
      setError(msg);
      toast.error('Connection failed', { description: msg });
      throw new Error(msg);
    }
  };

  const handleDisconnect = async () => {
    if (!api) return;
    const status = await api.spotify.disconnect();
    setConnectionStatus(status);
    setError(null);
    toast.info('Spotify disconnected');
  };

  const handleConnectYtMusic = async () => {
    if (!api) {
      const msg = 'Electron IPC bridge is unavailable in browser preview.';
      setError(msg);
      toast.error('Desktop bridge required', { description: msg });
      throw new Error(msg);
    }
    setError(null);
    const status = await api.ytmusic.connect();
    setYtMusicStatus(status);
    if (status.connected) {
      setActiveProvider('ytmusic');
      exitDemoMode();
      onConnected();
      toast.success('YouTube Music sync enabled', {
        description: 'Play YouTube Music in Chrome, Edge, or Brave and SONORA will sync automatically.',
      });
      setRoute('now-playing');
    } else {
      const msg = status.error || 'Failed to start System Media Sync.';
      setError(msg);
      toast.error('Connection failed', { description: msg });
      throw new Error(msg);
    }
  };

  const handleOpenYtBrowser = async () => {
    if (!api) return;
    await api.ytmusic.openPlayer();
  };

  const handleDisconnectYtMusic = async () => {
    if (!api) return;
    const status = await api.ytmusic.disconnect();
    setYtMusicStatus(status);
    if (connectionStatus.connected) {
      setActiveProvider('spotify');
    }
    setError(null);
    toast.info('YouTube Music disconnected');
  };

  return (
    <section className="relative z-10 flex h-full w-full flex-col items-center px-6 pt-6 pb-16 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="glass-surface my-auto w-full max-w-xl rounded-3xl p-7 sm:p-10 will-change-[transform,opacity]"
      >
        {/* Provider Switcher */}
        <div className="mb-6 flex items-center gap-2 rounded-2xl border border-white/10 bg-black/30 p-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedTab('spotify');
              if (connectionStatus.connected) setActiveProvider('spotify');
            }}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all ${
              selectedTab === 'spotify'
                ? 'bg-violet-600/30 text-white border border-violet-400/40 shadow-sm'
                : 'text-white/60 hover:text-white border border-transparent'
            }`}
          >
            <Wifi className="h-3.5 w-3.5" />
            <span>Spotify</span>
            {connectionStatus.connected && (
              <span className="h-2 w-2 rounded-full bg-[#1DB954]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedTab('ytmusic');
              if (ytMusicStatus.connected) setActiveProvider('ytmusic');
            }}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all ${
              selectedTab === 'ytmusic'
                ? 'bg-rose-600/30 text-white border border-rose-400/40 shadow-sm'
                : 'text-white/60 hover:text-white border border-transparent'
            }`}
          >
            <Music2 className="h-3.5 w-3.5" />
            <span>YouTube Music</span>
            {ytMusicStatus.connected && (
              <span className="h-2 w-2 rounded-full bg-[#FF0033]" />
            )}
          </button>
        </div>

        {selectedTab === 'ytmusic' ? (
          <>
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/20 border border-rose-400/35 text-rose-300">
                  <Music2 className="h-5 w-5" />
                </div>
                <div>
                  <h1 className="font-display text-2xl font-bold text-white">YouTube Music</h1>
                  <p className="text-xs text-white/55">Windows System Media Sync &bull; Browser &amp; PWA</p>
                </div>
              </div>

              <span
                className={`rounded-full px-3 py-1 text-xs font-medium border ${
                  ytMusicStatus.connected
                    ? 'border-emerald-400/30 bg-emerald-400/15 text-emerald-300'
                    : 'border-white/15 bg-white/5 text-white/60'
                }`}
              >
                {ytMusicStatus.connected ? 'Connected' : 'Not Connected'}
              </span>
            </div>

            {ytMusicStatus.connected ? (
              <div className="space-y-6">
                <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 p-4">
                  {ytMusicStatus.avatarUrl ? (
                    <img
                      src={ytMusicStatus.avatarUrl}
                      alt="YouTube Music Account"
                      className="h-14 w-14 rounded-full object-cover ring-2 ring-rose-400/40"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/25 font-display text-xl font-bold text-white">
                      YT
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate font-semibold text-white">
                        {ytMusicStatus.accountName || 'System Media Sync Active'}
                      </h3>
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    </div>
                    <p className="text-xs text-white/55">
                      Play YouTube Music in Chrome, Edge, Brave, or the YT Music PWA — SONORA syncs
                      artwork, progress, and media controls automatically.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <GlassButton
                    size="lg"
                    material="tinted"
                    className="flex-1 bg-violet-600 text-white"
                    onClick={() => {
                      setActiveProvider('ytmusic');
                      setRoute('now-playing');
                    }}
                  >
                    Enter Now Playing
                  </GlassButton>
                  <GlassButton
                    size="lg"
                    material="clear"
                    icon={<ExternalLink />}
                    iconPosition="start"
                    onClick={handleOpenYtBrowser}
                  >
                    Open in Browser
                  </GlassButton>
                  <GlassButton
                    size="lg"
                    material="tinted"
                    className="bg-rose-600 text-white"
                    icon={<LogOut />}
                    iconPosition="start"
                    onClick={handleDisconnectYtMusic}
                  >
                    Disconnect
                  </GlassButton>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <p className="text-sm text-white/70 leading-relaxed">
                  Stay signed in to YouTube Music in your regular browser (Chrome, Edge, Brave, or
                  the YT Music PWA). SONORA syncs directly with Windows System Media Controls so
                  you get live artwork, lyrics, and 3D visualizers without re-logging in.
                </p>

                {error && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="flex items-center gap-2 rounded-2xl border border-white/8 bg-white/[0.03] p-3.5 text-xs text-white/60">
                  <ShieldCheck className="h-4 w-4 text-rose-300 shrink-0" />
                  <span>
                    Zero Google credentials or cookies are stored by SONORA — only local Windows
                    Now Playing metadata is read.
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                  <GlassActionButton
                    aria-label="Connect YouTube Music"
                    size="lg"
                    material="tinted"
                    className="bg-rose-600 text-white"
                    pendingLabel="Connecting"
                    successLabel="Connected"
                    resetAfter={2500}
                    onAction={handleConnectYtMusic}
                  >
                    Connect System Media Sync
                  </GlassActionButton>
                  <GlassButton
                    size="lg"
                    material="clear"
                    tint={0.35}
                    onClick={() => enterDemoMode({ navigate: true })}
                  >
                    Use Demo Mode
                  </GlassButton>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-electric/20 border border-violet-electric/35 text-violet-glow">
              <Wifi className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-white">Spotify Connection</h1>
              <p className="text-xs text-white/55">Official OAuth 2.0 PKCE &bull; Zero Client Secrets</p>
            </div>
          </div>

          <span
            className={`rounded-full px-3 py-1 text-xs font-medium border ${
              connectionStatus.connected
                ? 'border-emerald-400/30 bg-emerald-400/15 text-emerald-300'
                : 'border-white/15 bg-white/5 text-white/60'
            }`}
          >
            {connectionStatus.connected ? 'Connected' : 'Not Connected'}
          </span>
        </div>

        {connectionStatus.connected && connectionStatus.user ? (
          <div className="space-y-6">
            <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 p-4">
              {connectionStatus.user.avatarUrl ? (
                <img
                  src={connectionStatus.user.avatarUrl}
                  alt={connectionStatus.user.displayName}
                  className="h-14 w-14 rounded-full object-cover ring-2 ring-violet-electric/40"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-violet-electric/25 font-display text-xl font-bold text-white">
                  {connectionStatus.user.displayName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="truncate font-semibold text-white">
                    {connectionStatus.user.displayName}
                  </h3>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                </div>
                <p className="text-xs text-white/55 capitalize">
                  Spotify {connectionStatus.user.product || 'Account'} • ID: {connectionStatus.user.id}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <GlassButton
                size="lg"
                material="tinted"
                className="flex-1 bg-violet-600 text-white"
                onClick={() => setRoute('now-playing')}
              >
                Enter Now Playing
              </GlassButton>
              <GlassButton
                size="lg"
                material="tinted"
                className="bg-rose-600 text-white"
                icon={<LogOut />}
                iconPosition="start"
                onClick={handleDisconnect}
              >
                Disconnect
              </GlassButton>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-sm text-white/70 leading-relaxed">
              SONORA connects directly to your Spotify account using OAuth 2.0 PKCE. Tokens are
              encrypted locally via your operating system keychain and never leave your device.
            </p>

            {connectionStatus.clientIdSource !== 'env' && (
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-white/60 mb-2">
                  Spotify App Client ID
                </label>
                <input
                  type="text"
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                  placeholder="Enter your Spotify Developer Client ID"
                  className="w-full rounded-xl border border-white/12 bg-black/40 px-4 py-3 text-sm text-white placeholder-white/30 focus:border-violet-electric focus:outline-none transition-colors duration-200"
                />
                <p className="mt-2 text-[11px] text-white/50 flex flex-wrap items-center justify-between gap-2">
                  <span>Redirect URI: http://127.0.0.1:43821/callback</span>
                  <button
                    type="button"
                    onClick={() => {
                      const url = 'https://developer.spotify.com/dashboard';
                      if (api) void api.system.openExternal(url);
                      else window.open(url, '_blank', 'noopener,noreferrer');
                    }}
                    className="inline-flex items-center gap-1 text-violet-glow hover:underline"
                  >
                    Spotify Dashboard <ExternalLink className="h-3 w-3" />
                  </button>
                </p>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center gap-2 rounded-2xl border border-white/8 bg-white/[0.03] p-3.5 text-xs text-white/60">
              <ShieldCheck className="h-4 w-4 text-violet-glow shrink-0" />
              <span>
                SONORA only reads playback metadata, artwork, and history. It never captures or
                records audio streams.
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              <GlassActionButton
                aria-label="Authorize with Spotify"
                size="lg"
                material="tinted"
                className="bg-violet-600 text-white"
                pendingLabel="Authorizing"
                successLabel="Connected"
                resetAfter={2500}
                onAction={handleConnect}
              >
                Authorize with Spotify
              </GlassActionButton>
              <GlassButton
                size="lg"
                material="clear"
                tint={0.35}
                onClick={() => enterDemoMode({ navigate: true })}
              >
                Use Demo Mode
              </GlassButton>
            </div>
          </div>
        )}
          </>
        )}
      </motion.div>
    </section>
  );
}

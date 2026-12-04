import { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, ExternalLink, LogOut, ShieldCheck, Wifi } from 'lucide-react';
import { getElectronAPI } from '@/services/electronBridge';
import { useSonoraStore } from '@/store/useSonoraStore';

interface ConnectSpotifyPageProps {
  onConnected: () => void;
}

export function ConnectSpotifyPage({ onConnected }: ConnectSpotifyPageProps) {
  const api = getElectronAPI();
  const connectionStatus = useSonoraStore((s) => s.connectionStatus);
  const setConnectionStatus = useSonoraStore((s) => s.setConnectionStatus);
  const settings = useSonoraStore((s) => s.settings);
  const setRoute = useSonoraStore((s) => s.setRoute);
  const enterDemoMode = useSonoraStore((s) => s.enterDemoMode);
  const exitDemoMode = useSonoraStore((s) => s.exitDemoMode);

  const [clientIdInput, setClientIdInput] = useState(settings.spotifyClientId || '');
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(connectionStatus.error);

  const handleConnect = async () => {
    if (!api) {
      setError('Electron IPC bridge is unavailable.');
      return;
    }
    setIsConnecting(true);
    setError(null);
    try {
      const status = await api.spotify.connect(clientIdInput.trim() || undefined);
      setConnectionStatus(status);
      if (status.connected) {
        exitDemoMode();
        onConnected();
        setRoute('now-playing');
      } else if (status.error) {
        setError(status.error);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spotify authentication failed.');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!api) return;
    const status = await api.spotify.disconnect();
    setConnectionStatus(status);
    setError(null);
  };

  return (
    <section className="relative z-10 flex h-full w-full items-center justify-center px-6 pt-12 pb-24 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55 }}
        className="glass-surface w-full max-w-xl rounded-3xl p-8 sm:p-10"
      >
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-electric/20 border border-violet-electric/35 text-violet-glow">
              <Wifi className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-white">Spotify Connection</h2>
              <p className="text-xs text-white/55">Official OAuth 2.0 PKCE • Zero Client Secrets</p>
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
              <button
                type="button"
                onClick={() => setRoute('now-playing')}
                className="flex-1 rounded-full bg-white px-6 py-3 text-sm font-semibold text-void hover:scale-[1.01] transition"
              >
                Enter Now Playing
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-2 rounded-full border border-rose-400/30 bg-rose-500/10 px-5 py-3 text-sm font-medium text-rose-200 hover:bg-rose-500/20 transition"
              >
                <LogOut className="h-4 w-4" />
                Disconnect
              </button>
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
                  className="w-full rounded-xl border border-white/12 bg-black/40 px-4 py-3 text-sm text-white placeholder-white/30 focus:border-violet-electric focus:outline-none"
                />
                <p className="mt-2 text-[11px] text-white/45 flex items-center justify-between gap-2">
                  <span>Redirect URI: http://127.0.0.1:43821/callback</span>
                  <button
                    type="button"
                    onClick={() => api?.system.openExternal('https://developer.spotify.com/dashboard')}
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

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={handleConnect}
                disabled={isConnecting}
                className="flex-1 rounded-full bg-white px-6 py-3.5 text-sm font-semibold text-void hover:scale-[1.01] disabled:opacity-60 transition shadow-[0_0_32px_rgba(139,92,246,0.4)]"
              >
                {isConnecting ? 'Waiting for Browser Auth...' : 'Authorize with Spotify'}
              </button>
              <button
                type="button"
                onClick={enterDemoMode}
                className="rounded-full border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-medium text-white/85 hover:bg-white/10 transition"
              >
                Use Demo Mode
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </section>
  );
}

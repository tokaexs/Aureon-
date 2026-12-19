"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveClientId = resolveClientId;
exports.getConnectionStatus = getConnectionStatus;
exports.startSpotifyOAuth = startSpotifyOAuth;
exports.disconnectSpotify = disconnectSpotify;
exports.getCurrentPlayback = getCurrentPlayback;
exports.getRecentlyPlayed = getRecentlyPlayed;
exports.getUserPlaylists = getUserPlaylists;
exports.getPlaylistTracks = getPlaylistTracks;
exports.controlPlayback = controlPlayback;
const node_crypto_1 = __importDefault(require("node:crypto"));
const node_http_1 = __importDefault(require("node:http"));
const node_os_1 = __importDefault(require("node:os"));
const electron_1 = require("electron");
const spotifyCompanion_1 = require("./spotifyCompanion");
const store_1 = require("./store");
const SPOTIFY_AUTH_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';
const SCOPES = [
    'user-read-currently-playing',
    'user-read-playback-state',
    'user-modify-playback-state',
    'user-read-recently-played',
    'user-read-private',
    'playlist-read-private',
    'playlist-read-collaborative',
].join(' ');
let rateLimitUntil = 0;
function getOAuthPort() {
    const port = Number(process.env.SONORA_OAUTH_PORT || 43821);
    return Number.isFinite(port) && port > 1024 ? port : 43821;
}
function getRedirectUri() {
    return `http://127.0.0.1:${getOAuthPort()}/callback`;
}
function resolveClientId() {
    const envId = (process.env.SPOTIFY_CLIENT_ID || '').trim();
    if (envId && envId !== 'your_spotify_client_id_here') {
        return { clientId: envId, source: 'env' };
    }
    const settingsId = (0, store_1.loadSettings)().spotifyClientId.trim();
    if (settingsId) {
        return { clientId: settingsId, source: 'settings' };
    }
    return { clientId: '', source: 'none' };
}
function base64UrlEncode(buffer) {
    return buffer
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}
function generatePkcePair() {
    const verifier = base64UrlEncode(node_crypto_1.default.randomBytes(64));
    const challenge = base64UrlEncode(node_crypto_1.default.createHash('sha256').update(verifier).digest());
    return { verifier, challenge };
}
async function exchangeCodeForTokens(code, verifier, clientId) {
    const body = new URLSearchParams({
        client_id: clientId,
        grant_type: 'authorization_code',
        code,
        redirect_uri: getRedirectUri(),
        code_verifier: verifier,
    });
    const res = await fetch(SPOTIFY_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
    });
    if (!res.ok) {
        const text = await res.text();
        throw new Error(`Spotify token exchange failed (${res.status}): ${text}`);
    }
    const data = (await res.json());
    const tokens = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token || '',
        expiresAt: Date.now() + data.expires_in * 1000,
        scope: data.scope,
    };
    (0, store_1.saveTokens)(tokens);
    return tokens;
}
async function refreshAccessToken() {
    const current = (0, store_1.loadTokens)();
    const { clientId } = resolveClientId();
    if (!current?.refreshToken || !clientId) {
        throw new Error('No refresh token or Spotify Client ID available.');
    }
    const body = new URLSearchParams({
        client_id: clientId,
        grant_type: 'refresh_token',
        refresh_token: current.refreshToken,
    });
    const res = await fetch(SPOTIFY_TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
    });
    if (!res.ok) {
        if (res.status === 400 || res.status === 401) {
            (0, store_1.clearTokens)();
        }
        throw new Error(`Spotify token refresh failed (${res.status})`);
    }
    const data = (await res.json());
    const updated = {
        accessToken: data.access_token,
        refreshToken: data.refresh_token || current.refreshToken,
        expiresAt: Date.now() + data.expires_in * 1000,
        scope: data.scope || current.scope,
    };
    (0, store_1.saveTokens)(updated);
    return updated;
}
async function getValidAccessToken() {
    let tokens = (0, store_1.loadTokens)();
    if (!tokens) {
        throw new Error('Not authenticated with Spotify.');
    }
    if (Date.now() >= tokens.expiresAt - 60_000) {
        tokens = await refreshAccessToken();
    }
    return tokens.accessToken;
}
async function spotifyFetch(endpoint, options = {}, retried = false) {
    if (Date.now() < rateLimitUntil) {
        const waitSec = Math.ceil((rateLimitUntil - Date.now()) / 1000);
        throw new Error(`Spotify rate limit active. Retrying in ${waitSec}s.`);
    }
    const token = await getValidAccessToken();
    const res = await fetch(`${SPOTIFY_API_BASE}${endpoint}`, {
        ...options,
        headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            ...(options.headers || {}),
        },
    });
    if (res.status === 401 && !retried) {
        await refreshAccessToken();
        return spotifyFetch(endpoint, options, true);
    }
    if (res.status === 429) {
        const retryAfter = Number(res.headers.get('Retry-After') || 5);
        rateLimitUntil = Date.now() + Math.max(1, retryAfter) * 1000;
        throw new Error(`Spotify rate limit reached. Waiting ${retryAfter}s.`);
    }
    return res;
}
async function getConnectionStatus() {
    const { clientId, source } = resolveClientId();
    const tokens = (0, store_1.loadTokens)();
    if (!tokens) {
        return {
            connected: false,
            hasClientId: Boolean(clientId),
            clientIdSource: source,
            user: null,
            expiresAt: null,
            error: null,
        };
    }
    try {
        const res = await spotifyFetch('/me');
        if (!res.ok) {
            return {
                connected: false,
                hasClientId: Boolean(clientId),
                clientIdSource: source,
                user: null,
                expiresAt: null,
                error: `Spotify profile check returned ${res.status}`,
            };
        }
        const profile = (await res.json());
        return {
            connected: true,
            hasClientId: Boolean(clientId),
            clientIdSource: source,
            user: {
                id: profile.id,
                displayName: profile.display_name || profile.id,
                email: profile.email,
                product: profile.product,
                avatarUrl: profile.images?.[0]?.url,
            },
            expiresAt: tokens.expiresAt,
            error: null,
        };
    }
    catch (err) {
        return {
            connected: false,
            hasClientId: Boolean(clientId),
            clientIdSource: source,
            user: null,
            expiresAt: null,
            error: err instanceof Error ? err.message : 'Unable to verify Spotify session.',
        };
    }
}
async function startSpotifyOAuth(customClientId) {
    if (customClientId && customClientId.trim()) {
        (0, store_1.saveSettings)({ spotifyClientId: customClientId.trim() });
    }
    const { clientId } = resolveClientId();
    if (!clientId) {
        throw new Error('Spotify Client ID is missing. Add SPOTIFY_CLIENT_ID to .env or enter your Client ID in Settings / Connection.');
    }
    const port = getOAuthPort();
    const redirectUri = getRedirectUri();
    const { verifier, challenge } = generatePkcePair();
    const state = base64UrlEncode(node_crypto_1.default.randomBytes(24));
    return new Promise((resolve, reject) => {
        let settled = false;
        const server = node_http_1.default.createServer(async (req, res) => {
            if (!req.url)
                return;
            const reqUrl = new URL(req.url, `http://127.0.0.1:${port}`);
            if (reqUrl.pathname !== '/callback') {
                res.writeHead(404);
                res.end('Not found');
                return;
            }
            const errorParam = reqUrl.searchParams.get('error');
            const codeParam = reqUrl.searchParams.get('code');
            const stateParam = reqUrl.searchParams.get('state');
            const sendHtml = (title, subtitle, ok) => {
                res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end(`<!doctype html>
<html>
<head><meta charset="utf-8"><title>AUREON — Spotify Auth</title></head>
<body style="margin:0;background:#040407;color:#fff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;">
  <div style="text-align:center;padding:40px;border-radius:24px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);max-width:420px;">
    <div style="font-size:12px;letter-spacing:0.3em;color:#A78BFA;margin-bottom:12px;">AUREON</div>
    <h1 style="margin:0 0 10px;font-size:22px;">${title}</h1>
    <p style="margin:0;color:rgba(255,255,255,0.68);font-size:14px;line-height:1.5;">${subtitle}</p>
  </div>
</body>
</html>`);
            };
            const cleanup = () => {
                clearTimeout(timeout);
                server.close();
            };
            if (errorParam) {
                sendHtml('Authorization Cancelled', `Spotify returned: ${errorParam}. You may close this tab.`, false);
                cleanup();
                if (!settled) {
                    settled = true;
                    reject(new Error(`Spotify authorization denied: ${errorParam}`));
                }
                return;
            }
            if (!codeParam || stateParam !== state) {
                sendHtml('Verification Failed', 'Invalid OAuth state or missing authorization code.', false);
                cleanup();
                if (!settled) {
                    settled = true;
                    reject(new Error('OAuth state mismatch or missing authorization code.'));
                }
                return;
            }
            try {
                await exchangeCodeForTokens(codeParam, verifier, clientId);
                sendHtml('Connected to AUREON', 'Authentication succeeded. You can close this window and return to AUREON.', true);
                cleanup();
                const status = await getConnectionStatus();
                if (!settled) {
                    settled = true;
                    resolve(status);
                }
            }
            catch (err) {
                sendHtml('Connection Error', 'Failed to exchange Spotify authorization code.', false);
                cleanup();
                if (!settled) {
                    settled = true;
                    reject(err);
                }
            }
        });
        const timeout = setTimeout(() => {
            server.close();
            if (!settled) {
                settled = true;
                reject(new Error('Spotify authentication timed out after 3 minutes.'));
            }
        }, 180_000);
        server.on('error', (err) => {
            clearTimeout(timeout);
            if (!settled) {
                settled = true;
                reject(new Error(`Could not start local OAuth callback server on port ${port}: ${err.message}`));
            }
        });
        server.listen(port, '127.0.0.1', () => {
            const authUrl = new URL(SPOTIFY_AUTH_URL);
            authUrl.searchParams.set('client_id', clientId);
            authUrl.searchParams.set('response_type', 'code');
            authUrl.searchParams.set('redirect_uri', redirectUri);
            authUrl.searchParams.set('scope', SCOPES);
            authUrl.searchParams.set('code_challenge_method', 'S256');
            authUrl.searchParams.set('code_challenge', challenge);
            authUrl.searchParams.set('state', state);
            void electron_1.shell.openExternal(authUrl.toString());
        });
    });
}
async function disconnectSpotify() {
    (0, store_1.clearTokens)();
    return getConnectionStatus();
}
function mapTrack(raw) {
    const sortedImages = [...(raw.album?.images || [])].sort((a, b) => (b.width || 0) - (a.width || 0));
    return {
        id: raw.id,
        uri: raw.uri,
        title: raw.name,
        artist: raw.artists.map((a) => a.name).join(', '),
        artists: raw.artists.map((a) => a.name),
        album: raw.album?.name || 'Unknown Album',
        albumArtUrl: sortedImages[0]?.url || '',
        durationMs: raw.duration_ms,
        explicit: raw.explicit,
        popularity: raw.popularity,
        releaseDate: raw.album?.release_date,
        externalUrl: raw.external_urls?.spotify,
    };
}
async function getCurrentPlayback() {
    const reqStart = Date.now();
    const res = await spotifyFetch('/me/player');
    if (res.status === 204) {
        return {
            isPlaying: false,
            progressMs: 0,
            timestamp: Date.now(),
            track: null,
            device: null,
            hasActiveDevice: false,
            isDemoMode: false,
            error: null,
        };
    }
    if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Spotify playback error (${res.status}): ${errText}`);
    }
    const data = (await res.json());
    const nowMs = Date.now();
    const halfRttMs = data.is_playing ? Math.min(250, Math.round((nowMs - reqStart) * 0.4)) : 0;
    return {
        isPlaying: data.is_playing,
        progressMs: (data.progress_ms ?? 0) + halfRttMs,
        timestamp: nowMs,
        track: data.item ? mapTrack(data.item) : null,
        device: data.device
            ? {
                id: data.device.id,
                name: data.device.name,
                type: data.device.type,
                isActive: data.device.is_active,
                volumePercent: data.device.volume_percent,
            }
            : null,
        hasActiveDevice: Boolean(data.device?.is_active),
        isDemoMode: false,
        shuffleState: data.shuffle_state,
        repeatState: data.repeat_state,
        error: null,
    };
}
async function getRecentlyPlayed(limit = 20) {
    const safeLimit = Math.min(50, Math.max(1, limit));
    const res = await spotifyFetch(`/me/player/recently-played?limit=${safeLimit}`);
    if (!res.ok) {
        throw new Error(`Failed to fetch recently played (${res.status})`);
    }
    const data = (await res.json());
    return data.items.map((item, idx) => ({
        id: `${item.track.id}-${item.played_at}-${idx}`,
        playedAt: item.played_at,
        track: mapTrack(item.track),
    }));
}
async function getUserPlaylists(limit = 25) {
    const tokens = (0, store_1.loadTokens)();
    if (tokens?.scope && !tokens.scope.includes('playlist-read-private')) {
        // Existing OAuth token was granted before playlist scopes were added; avoid 403 spam until user reconnects.
        return [];
    }
    const safeLimit = Math.min(50, Math.max(1, limit));
    const res = await spotifyFetch(`/me/playlists?limit=${safeLimit}`);
    if (res.status === 403) {
        return [];
    }
    if (!res.ok) {
        throw new Error(`Failed to fetch Spotify playlists (${res.status})`);
    }
    const data = (await res.json());
    return (data.items || [])
        .filter((pl) => Boolean(pl && pl.id))
        .map((pl) => ({
        id: pl.id,
        name: pl.name,
        description: pl.description || '',
        uri: pl.uri,
        imageUrl: pl.images?.[0]?.url || '',
        totalTracks: pl.items?.total ?? pl.tracks?.total ?? 0,
        ownerName: pl.owner?.display_name || 'Spotify',
    }));
}
async function getPlaylistTracks(playlistId, maxTracks = 1000) {
    const pageSize = 100;
    const encodedId = encodeURIComponent(playlistId);
    const allTracks = [];
    let offset = 0;
    let useLegacyTracksEndpoint = false;
    while (allTracks.length < maxTracks) {
        const endpoint = useLegacyTracksEndpoint
            ? `/playlists/${encodedId}/tracks?limit=${pageSize}&offset=${offset}`
            : `/playlists/${encodedId}/items?limit=${pageSize}&offset=${offset}`;
        let res = await spotifyFetch(endpoint);
        if (offset === 0 && !useLegacyTracksEndpoint && (res.status === 404 || res.status === 400)) {
            useLegacyTracksEndpoint = true;
            res = await spotifyFetch(`/playlists/${encodedId}/tracks?limit=${pageSize}&offset=${offset}`);
        }
        if (!res.ok) {
            let detail = '';
            try {
                const errJson = (await res.json());
                if (errJson?.error?.message)
                    detail = `: ${errJson.error.message}`;
            }
            catch {
                // Ignore parse error
            }
            throw new Error(`Failed to fetch playlist tracks (${res.status}${detail})`);
        }
        const data = (await res.json());
        const pageItems = data.items || [];
        for (const entry of pageItems) {
            const raw = entry.item ?? entry.track ?? null;
            if (raw && raw.id && raw.name) {
                allTracks.push(mapTrack(raw));
            }
        }
        if (!data.next || pageItems.length < pageSize) {
            break;
        }
        offset += pageSize;
    }
    return allTracks.slice(0, maxTracks);
}
async function resolvePreferredDeviceId() {
    try {
        const res = await spotifyFetch('/me/player/devices');
        if (!res.ok)
            return null;
        const data = (await res.json());
        const devices = (data.devices || []).filter((d) => Boolean(d.id) && !d.is_restricted);
        if (devices.length === 0)
            return null;
        const active = devices.find((d) => d.is_active);
        if (active?.id)
            return active.id;
        const hostLower = node_os_1.default.hostname().toLowerCase();
        const localComputer = devices.find((d) => d.type.toLowerCase() === 'computer' && d.name.toLowerCase().includes(hostLower));
        if (localComputer?.id)
            return localComputer.id;
        const anyComputer = devices.find((d) => d.type.toLowerCase() === 'computer');
        if (anyComputer?.id)
            return anyComputer.id;
        return devices[0].id;
    }
    catch {
        return null;
    }
}
async function controlPlayback(action, value, uri) {
    try {
        let endpoint = '';
        let method = 'PUT';
        let body;
        switch (action) {
            case 'play':
                endpoint = '/me/player/play';
                if (uri) {
                    if (uri.startsWith('spotify:playlist:') || uri.startsWith('spotify:album:') || uri.startsWith('spotify:artist:')) {
                        body = JSON.stringify({ context_uri: uri });
                    }
                    else {
                        body = JSON.stringify({ uris: [uri] });
                    }
                }
                break;
            case 'pause':
                endpoint = '/me/player/pause';
                break;
            case 'next':
                endpoint = '/me/player/next';
                method = 'POST';
                break;
            case 'previous':
                endpoint = '/me/player/previous';
                method = 'POST';
                break;
            case 'seek':
                endpoint = `/me/player/seek?position_ms=${Math.max(0, Math.round(value ?? 0))}`;
                break;
            case 'volume':
                endpoint = `/me/player/volume?volume_percent=${Math.min(100, Math.max(0, Math.round(value ?? 50)))}`;
                break;
            case 'shuffle':
                endpoint = `/me/player/shuffle?state=${value ? 'true' : 'false'}`;
                break;
            case 'repeat': {
                const state = value === 2 ? 'track' : value === 1 ? 'context' : 'off';
                endpoint = `/me/player/repeat?state=${state}`;
                break;
            }
        }
        let res = await spotifyFetch(endpoint, { method, body });
        if (res.status === 404) {
            let deviceId = await resolvePreferredDeviceId();
            if (!deviceId && (0, store_1.loadSettings)().autoManageSpotify) {
                await (0, spotifyCompanion_1.launchSpotifyInBackground)();
                for (let attempt = 0; attempt < 3 && !deviceId; attempt++) {
                    await new Promise((r) => setTimeout(r, 1200));
                    deviceId = await resolvePreferredDeviceId();
                }
            }
            if (deviceId) {
                const sep = endpoint.includes('?') ? '&' : '?';
                const targetedEndpoint = `${endpoint}${sep}device_id=${encodeURIComponent(deviceId)}`;
                if (action !== 'play') {
                    await spotifyFetch('/me/player', {
                        method: 'PUT',
                        body: JSON.stringify({ device_ids: [deviceId], play: false }),
                    }).catch(() => { });
                }
                res = await spotifyFetch(targetedEndpoint, { method, body });
                if (res.status === 404) {
                    await spotifyFetch('/me/player', {
                        method: 'PUT',
                        body: JSON.stringify({ device_ids: [deviceId], play: action === 'play' }),
                    }).catch(() => { });
                    res = await spotifyFetch(targetedEndpoint, { method, body });
                }
            }
        }
        if (res.status === 204 || res.status === 200 || res.status === 202) {
            return { ok: true };
        }
        if (res.status === 403) {
            return { ok: false, error: 'Playback control requires a Spotify Premium account.' };
        }
        if (res.status === 404) {
            return { ok: false, error: 'No active Spotify playback device found. Open Spotify on a device first.' };
        }
        return { ok: false, error: `Spotify playback command failed (${res.status}).` };
    }
    catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Playback control error.' };
    }
}

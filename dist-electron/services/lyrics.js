"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchLyricsForTrack = fetchLyricsForTrack;
const store_1 = require("./store");
const DEMO_LYRICS_MAP = {
    'demo-1': [
        { timeMs: 0, text: 'Midnight horizon bends into ultraviolet' },
        { timeMs: 6500, text: 'Static dissolves across the glass sky' },
        { timeMs: 13000, text: 'Every frequency paints a quiet constellation' },
        { timeMs: 20000, text: 'Drifting through obsidian light' },
        { timeMs: 27000, text: 'Hold the pulse inside the atmosphere' },
        { timeMs: 34000, text: 'Weightless in the velvet meridian' },
        { timeMs: 42000, text: 'Echoes turning into liquid chrome' },
        { timeMs: 50000, text: 'Your music, your visual universe' },
    ],
    'demo-2': [
        { timeMs: 0, text: 'Electric currents wake the darkened floor' },
        { timeMs: 5500, text: 'Prisms fracture into cobalt and violet' },
        { timeMs: 11500, text: 'Spinning geometry beneath the neon tide' },
        { timeMs: 18000, text: 'No gravity can keep the rhythm still' },
        { timeMs: 25000, text: 'Catch the shimmer in the ultraviolet rain' },
        { timeMs: 32000, text: 'We are luminous in motion' },
    ],
    'demo-3': [
        { timeMs: 0, text: 'Silver satellites orbit a silent sea' },
        { timeMs: 7000, text: 'Breathing in the space between two chords' },
        { timeMs: 15000, text: 'A single horizon of indigo mist' },
        { timeMs: 23000, text: 'Time slows down to match the tide' },
        { timeMs: 31000, text: 'Floating through the afterglow' },
    ],
    'demo-4': [
        { timeMs: 0, text: 'Chrome monoliths rise in zero gravity' },
        { timeMs: 6000, text: 'Reflections of a thousand distant suns' },
        { timeMs: 12500, text: 'Subharmonic waves across the void' },
        { timeMs: 19500, text: 'Enter the architecture of sound' },
        { timeMs: 27000, text: 'Infinite resonance in deep space' },
    ],
};
function stripTranslationLines(lines) {
    const fullParenCount = lines.filter((l) => /^\([^()]{8,}\)$/.test(l.text)).length;
    const hasBilingualTranslations = fullParenCount >= 3 && fullParenCount / Math.max(1, lines.length) >= 0.2;
    const filtered = [];
    for (const line of lines) {
        const prev = filtered[filtered.length - 1];
        const isParenLine = /^\([^()]+\)$/.test(line.text);
        // Drop translation lines that share the exact same timestamp as the preceding lyric
        if (isParenLine && prev && line.timeMs !== null && prev.timeMs === line.timeMs) {
            continue;
        }
        // In bilingual translation LRCs, drop full-phrase parenthesized translation lines
        if (hasBilingualTranslations && /^\([^()]{8,}\)$/.test(line.text)) {
            continue;
        }
        filtered.push(line);
    }
    return filtered.length > 0 ? filtered : lines;
}
function parseLrc(lrcText) {
    const lines = [];
    const regex = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    for (const rawLine of lrcText.split(/\r?\n/)) {
        const tags = [...rawLine.matchAll(regex)];
        if (tags.length === 0)
            continue;
        const text = rawLine.replace(regex, '').trim();
        if (!text)
            continue;
        for (const match of tags) {
            const minutes = Number(match[1]);
            const seconds = Number(match[2]);
            const fraction = match[3] ? Number(match[3].padEnd(3, '0')) : 0;
            lines.push({ timeMs: minutes * 60_000 + seconds * 1000 + fraction, text });
        }
    }
    lines.sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0));
    const normalized = [];
    for (const line of lines) {
        const previous = normalized[normalized.length - 1];
        if (previous?.timeMs === line.timeMs) {
            if (previous.text !== line.text)
                previous.text = `${previous.text} ${line.text}`;
        }
        else {
            normalized.push(line);
        }
    }
    return normalized;
}
function cleanTrackTitle(title) {
    return title
        .replace(/\s*[-–—]\s*(?:radio edit|single version|album version|extended mix|club mix)\b.*$/i, '')
        .replace(/\s*-\s*From\s+["'].*?["']/i, '')
        .replace(/\s*\([^)]*(?:remaster|version|feat\.|ft\.|from\s+|official|lyrical|lyric\s+video|full\s+video|full\s+song|audio|video)[^)]*\)/gi, '')
        .replace(/\s*\[[^\]]*\]/g, '')
        .replace(/\s*\|.*$/, '')
        .replace(/\s+(?:feat(?:uring)?|ft)\.?\s+.*$/i, '')
        .replace(/\s+(?:8k|4k|hd|full\s+video\s+song|full\s+song|full\s+video|video\s+song|official\s+music\s+video|official\s+video|lyrical\s+video|lyrics\s+video|lyric\s+video|official\s+audio|audio\s+song)\b.*$/i, '')
        .trim();
}
function normalizeMatchText(value) {
    return cleanTrackTitle(value)
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}
function payloadToResult(data, params, hostname) {
    if (data.instrumental) {
        return {
            trackId: params.trackId,
            title: params.title,
            artist: params.artist,
            source: 'licensed-api',
            providerName: hostname,
            isSynced: false,
            lines: [],
            notice: 'This track is marked as instrumental.',
        };
    }
    if (data.syncedLyrics) {
        const parsed = stripTranslationLines(parseLrc(data.syncedLyrics));
        if (parsed.length > 0) {
            return {
                trackId: params.trackId,
                title: params.title,
                artist: params.artist,
                source: 'licensed-api',
                providerName: hostname,
                isSynced: true,
                lines: parsed,
            };
        }
    }
    if (data.plainLyrics) {
        const plainLines = stripTranslationLines(data.plainLyrics
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .map((text) => ({ timeMs: null, text })));
        if (plainLines.length > 0) {
            return {
                trackId: params.trackId,
                title: params.title,
                artist: params.artist,
                source: 'licensed-api',
                providerName: hostname,
                isSynced: false,
                lines: plainLines,
            };
        }
    }
    return null;
}
async function fetchJsonWithTimeout(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent': 'AUREON-Desktop/1.0.0',
                Accept: 'application/json',
            },
            signal: controller.signal,
        });
        if (!res.ok) {
            return { ok: false, status: res.status };
        }
        const data = (await res.json());
        return { ok: true, status: res.status, data };
    }
    finally {
        clearTimeout(timer);
    }
}
const LYRICS_CACHE_MAX = 80;
const lyricsCache = new Map();
function cacheLyrics(key, value) {
    if (lyricsCache.size >= LYRICS_CACHE_MAX) {
        const oldestKey = lyricsCache.keys().next().value;
        if (oldestKey !== undefined)
            lyricsCache.delete(oldestKey);
    }
    lyricsCache.set(key, value);
    return value;
}
async function fetchLyricsForTrack(params) {
    if (params.isDemo) {
        const demoLines = DEMO_LYRICS_MAP[params.trackId] || DEMO_LYRICS_MAP['demo-1'];
        return {
            trackId: params.trackId,
            title: params.title,
            artist: params.artist,
            source: 'mock-demo',
            providerName: 'AUREON Demo Lyrics (Mock)',
            isSynced: true,
            lines: demoLines,
            notice: 'Demo mode uses clearly labeled mock lyrics for previewing the Lyrics experience.',
        };
    }
    const settings = (0, store_1.loadSettings)();
    const envUrl = (process.env.LYRICS_API_URL || '').trim();
    const providerUrl = (settings.lyricsProviderUrl || envUrl).trim();
    const isEnabled = settings.enableLicensedLyrics || Boolean(envUrl);
    if (!isEnabled || !providerUrl) {
        return {
            trackId: params.trackId,
            title: params.title,
            artist: params.artist,
            source: 'unavailable',
            providerName: 'None configured',
            isSynced: false,
            lines: [],
            notice: 'Licensed lyrics provider is not enabled. Configure a licensed lyrics API endpoint in Settings to display lyrics for Spotify tracks.',
        };
    }
    const cacheKey = `${providerUrl}|${params.trackId}|${params.title}|${params.artist}|${Math.round(params.durationMs / 1000)}`;
    const cached = lyricsCache.get(cacheKey);
    if (cached)
        return cached;
    try {
        const url = new URL(providerUrl);
        url.searchParams.set('track_name', params.title);
        url.searchParams.set('artist_name', params.artist);
        if (params.album)
            url.searchParams.set('album_name', params.album);
        if (params.durationMs > 0) {
            url.searchParams.set('duration', String(Math.round(params.durationMs / 1000)));
        }
        let plainFallback = null;
        const direct = await fetchJsonWithTimeout(url.toString());
        if (direct.ok && direct.data) {
            const mapped = payloadToResult(direct.data, params, url.hostname);
            if (mapped?.isSynced)
                return cacheLyrics(cacheKey, mapped);
            if (mapped)
                plainFallback = mapped;
        }
        // Fallback to LRCLIB search endpoint when exact metadata lookup misses or only returns unsynced plain lyrics
        if (url.hostname.includes('lrclib.net')) {
            const rawPrimary = params.artist.split(',')[0]?.trim() || params.artist;
            const primaryArtist = rawPrimary.toLowerCase() === 'youtube music' || rawPrimary.toLowerCase() === 'youtube'
                ? ''
                : cleanTrackTitle(rawPrimary);
            const cleanedTitle = cleanTrackTitle(params.title);
            const searchUrl = new URL('https://lrclib.net/api/search');
            searchUrl.searchParams.set('q', `${normalizeMatchText(cleanedTitle)} ${normalizeMatchText(primaryArtist)}`.trim());
            const searchRes = await fetchJsonWithTimeout(searchUrl.toString());
            if (searchRes.ok && Array.isArray(searchRes.data) && searchRes.data.length > 0) {
                const targetSec = params.durationMs > 0 ? params.durationMs / 1000 : 0;
                const targetTitle = normalizeMatchText(cleanedTitle);
                const targetArtist = normalizeMatchText(primaryArtist);
                const synced = searchRes.data
                    .filter((item) => Boolean(item.syncedLyrics))
                    .map((item) => {
                    const candidateTitle = normalizeMatchText(item.trackName ?? '');
                    const candidateArtist = normalizeMatchText(item.artistName ?? '');
                    const titleMatches = !candidateTitle || candidateTitle === targetTitle ||
                        candidateTitle.includes(targetTitle) || targetTitle.includes(candidateTitle);
                    const artistMatches = !targetArtist || !candidateArtist ||
                        candidateArtist.includes(targetArtist) || targetArtist.includes(candidateArtist);
                    const durationDiff = targetSec > 0 && typeof item.duration === 'number'
                        ? Math.abs(item.duration - targetSec)
                        : targetSec > 0
                            ? Number.POSITIVE_INFINITY
                            : 0;
                    return { item, titleMatches, artistMatches, durationDiff };
                })
                    .filter((candidate) => candidate.titleMatches && candidate.artistMatches && candidate.durationDiff <= 5)
                    .sort((a, b) => a.durationDiff - b.durationDiff);
                const bestSynced = synced[0]?.item;
                if (bestSynced) {
                    const mapped = payloadToResult(bestSynced, params, url.hostname);
                    if (mapped)
                        return cacheLyrics(cacheKey, mapped);
                }
                if (!plainFallback) {
                    const bestPlain = searchRes.data.find((item) => {
                        if (!item.plainLyrics)
                            return false;
                        const candidateTitle = normalizeMatchText(item.trackName ?? '');
                        const candidateArtist = normalizeMatchText(item.artistName ?? '');
                        const titleMatches = !candidateTitle || candidateTitle === targetTitle ||
                            candidateTitle.includes(targetTitle) || targetTitle.includes(candidateTitle);
                        const artistMatches = !targetArtist || !candidateArtist ||
                            candidateArtist.includes(targetArtist) || targetArtist.includes(candidateArtist);
                        return titleMatches && artistMatches;
                    });
                    if (bestPlain) {
                        const mapped = payloadToResult(bestPlain, params, url.hostname);
                        if (mapped)
                            return cacheLyrics(cacheKey, mapped);
                    }
                }
            }
        }
        if (plainFallback) {
            return cacheLyrics(cacheKey, plainFallback);
        }
        return cacheLyrics(cacheKey, {
            trackId: params.trackId,
            title: params.title,
            artist: params.artist,
            source: 'unavailable',
            providerName: url.hostname,
            isSynced: false,
            lines: [],
            notice: 'No lyrics were found for this track from the configured provider.',
        });
    }
    catch (err) {
        return {
            trackId: params.trackId,
            title: params.title,
            artist: params.artist,
            source: 'unavailable',
            providerName: 'Licensed Provider',
            isSynced: false,
            lines: [],
            notice: err instanceof Error ? err.message : 'Unable to reach lyrics provider.',
        };
    }
}

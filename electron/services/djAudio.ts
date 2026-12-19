export interface DjSearchTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArtUrl: string;
  durationMs: number;
  previewUrl: string;
  source: 'itunes' | 'deezer';
}

const ALLOWED_AUDIO_SUFFIXES = [
  'itunes.apple.com',
  'mzstatic.com',
  'dzcdn.net',
  'scdn.co',
  'spotifycdn.com',
];

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

function isAllowedAudioHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return ALLOWED_AUDIO_SUFFIXES.some((suffix) => lower === suffix || lower.endsWith(`.${suffix}`));
}

async function fetchWithTimeout(url: string, timeoutMs = 12_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface ItunesSearchResult {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  previewUrl?: string;
}

interface DeezerSearchResult {
  id?: number;
  title?: string;
  duration?: number;
  preview?: string;
  artist?: { name?: string };
  album?: { title?: string; cover_medium?: string; cover_big?: string };
}

export async function searchDjTracks(rawQuery: string): Promise<DjSearchTrack[]> {
  const query = rawQuery.trim();
  if (!query) return [];

  // Primary: iTunes Search API (reliable 30s AAC previews)
  try {
    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=15`;
    const res = await fetchWithTimeout(itunesUrl, 9_000);
    if (res.ok) {
      const data = (await res.json()) as { results?: ItunesSearchResult[] };
      const mapped: DjSearchTrack[] = (data.results || [])
        .filter((item) => Boolean(item.previewUrl && item.trackName))
        .map((item) => ({
          id: `itunes:${item.trackId ?? `${item.trackName}-${item.artistName}`}`,
          title: (item.trackName || 'Untitled').trim(),
          artist: (item.artistName || 'Unknown Artist').trim(),
          album: (item.collectionName || '').trim(),
          albumArtUrl: (item.artworkUrl100 || '').replace(/100x100bb/i, '300x300bb'),
          durationMs: item.trackTimeMillis ?? 30_000,
          previewUrl: item.previewUrl || '',
          source: 'itunes' as const,
        }));
      if (mapped.length > 0) return mapped;
    }
  } catch {
    // Fall through to Deezer
  }

  // Fallback: Deezer public search API
  try {
    const deezerUrl = `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=15`;
    const res = await fetchWithTimeout(deezerUrl, 9_000);
    if (res.ok) {
      const data = (await res.json()) as { data?: DeezerSearchResult[] };
      return (data.data || [])
        .filter((item) => Boolean(item.preview && item.title))
        .map((item) => ({
          id: `deezer:${item.id ?? `${item.title}-${item.artist?.name}`}`,
          title: (item.title || 'Untitled').trim(),
          artist: (item.artist?.name || 'Unknown Artist').trim(),
          album: (item.album?.title || '').trim(),
          albumArtUrl: item.album?.cover_big || item.album?.cover_medium || '',
          durationMs: (item.duration ?? 30) * 1000,
          previewUrl: item.preview || '',
          source: 'deezer' as const,
        }));
    }
  } catch {
    // Return empty list below
  }

  return [];
}

export async function resolveTrackAudio(title: string, artist: string): Promise<DjSearchTrack | null> {
  const cleanTitle = title.trim();
  const cleanArtist = artist.trim();
  if (!cleanTitle) return null;

  const normTitle = cleanTitle.toLowerCase();
  const normArtist = cleanArtist.toLowerCase().split(/[,&]/)[0]?.trim() || '';

  const pickBest = (candidates: DjSearchTrack[]): DjSearchTrack | null => {
    if (candidates.length === 0) return null;
    const exact = candidates.find(
      (c) =>
        c.title.toLowerCase().includes(normTitle) &&
        (!normArtist || c.artist.toLowerCase().includes(normArtist))
    );
    if (exact) return exact;
    const titleMatch = candidates.find((c) => c.title.toLowerCase().includes(normTitle));
    return titleMatch ?? candidates[0];
  };

  const combinedResults = await searchDjTracks(`${cleanTitle} ${cleanArtist}`.trim());
  const bestCombined = pickBest(combinedResults);
  if (bestCombined) return bestCombined;

  if (cleanArtist) {
    const titleOnlyResults = await searchDjTracks(cleanTitle);
    return pickBest(titleOnlyResults);
  }

  return null;
}

export async function fetchAudioBytes(
  rawUrl: string
): Promise<{ ok: boolean; bytes?: Uint8Array; mimeType?: string; error?: string }> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only HTTPS audio URLs are permitted.' };
    }
    if (!isAllowedAudioHost(parsed.hostname)) {
      return { ok: false, error: `Audio host not allowed: ${parsed.hostname}` };
    }

    const res = await fetchWithTimeout(parsed.toString(), 12_000);
    if (!res.ok) {
      return { ok: false, error: `Audio download failed (${res.status}).` };
    }

    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > MAX_AUDIO_BYTES) {
      return { ok: false, error: 'Audio file exceeds the 20MB limit.' };
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > MAX_AUDIO_BYTES) {
      return { ok: false, error: 'Audio file exceeds the 20MB limit.' };
    }

    const contentType = res.headers.get('content-type') || 'audio/mp4';
    const mimeType = contentType.split(';')[0]?.trim() || 'audio/mp4';
    return {
      ok: true,
      bytes: new Uint8Array(buffer),
      mimeType,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to fetch audio stream.',
    };
  }
}

export async function fetchImageDataUrl(
  rawUrl: string
): Promise<{ ok: boolean; dataUrl?: string; error?: string }> {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only HTTPS image URLs are permitted.' };
    }

    const res = await fetchWithTimeout(parsed.toString(), 10_000);
    if (!res.ok) {
      return { ok: false, error: `Image download failed (${res.status}).` };
    }

    const contentType = (res.headers.get('content-type') || '').split(';')[0]?.trim() || '';
    if (!contentType.startsWith('image/')) {
      return { ok: false, error: 'URL did not return an image.' };
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength > MAX_IMAGE_BYTES) {
      return { ok: false, error: 'Image exceeds 6MB limit.' };
    }

    const base64 = Buffer.from(buffer).toString('base64');
    return {
      ok: true,
      dataUrl: `data:${contentType};base64,${base64}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to fetch image.',
    };
  }
}

import { RecentlyPlayedItem, TrackMetadata } from '@/types/sonora';

function createArtSvg(c1: string, c2: string, c3: string, glyph: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">
    <defs>
      <radialGradient id="g1" cx="30%" cy="25%" r="75%">
        <stop offset="0%" stop-color="${c1}" />
        <stop offset="55%" stop-color="${c2}" />
        <stop offset="100%" stop-color="#05050a" />
      </radialGradient>
      <linearGradient id="g2" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c3}" stop-opacity="0.85" />
        <stop offset="100%" stop-color="${c1}" stop-opacity="0.15" />
      </linearGradient>
    </defs>
    <rect width="600" height="600" fill="url(#g1)" />
    <circle cx="300" cy="300" r="185" fill="none" stroke="url(#g2)" stroke-width="2.5" opacity="0.7" />
    <circle cx="300" cy="300" r="125" fill="url(#g2)" opacity="0.28" />
    <path d="M120 420 Q300 180 480 390" fill="none" stroke="${c3}" stroke-width="3" opacity="0.65" />
    <text x="50%" y="53%" dominant-baseline="middle" text-anchor="middle" fill="rgba(255,255,255,0.85)" font-family="sans-serif" font-size="22" letter-spacing="12">${glyph}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const DEMO_TRACKS: TrackMetadata[] = [
  {
    id: 'demo-1',
    uri: 'spotify:track:demo-1',
    title: 'Velvet Meridian',
    artist: 'Kaelen Voss, Lunaire',
    artists: ['Kaelen Voss', 'Lunaire'],
    album: 'Obsidian Echoes',
    albumArtUrl: createArtSvg('#8B5CF6', '#312E81', '#38BDF8', 'MERIDIAN'),
    durationMs: 242000,
    explicit: false,
    popularity: 84,
    releaseDate: '2025-11-14',
    visualEnergyHint: 0.55,
  },
  {
    id: 'demo-2',
    uri: 'spotify:track:demo-2',
    title: 'Ultraviolet Pulse',
    artist: 'Nocturne Circuit',
    artists: ['Nocturne Circuit'],
    album: 'Prism Geometry',
    albumArtUrl: createArtSvg('#EC4899', '#6D28D9', '#3B82F6', 'PRISM'),
    durationMs: 198000,
    explicit: false,
    popularity: 91,
    releaseDate: '2026-02-02',
    visualEnergyHint: 0.92,
  },
  {
    id: 'demo-3',
    uri: 'spotify:track:demo-3',
    title: 'Silver Satellites',
    artist: 'Mira Solis',
    artists: ['Mira Solis'],
    album: 'Afterglow Horizon',
    albumArtUrl: createArtSvg('#0EA5E9', '#1E1B4B', '#A78BFA', 'HORIZON'),
    durationMs: 268000,
    explicit: false,
    popularity: 79,
    releaseDate: '2025-08-21',
    visualEnergyHint: 0.38,
  },
  {
    id: 'demo-4',
    uri: 'spotify:track:demo-4',
    title: 'Monolith (Liquid Chrome)',
    artist: 'Aetheris',
    artists: ['Aetheris'],
    album: 'Architecture of Sound',
    albumArtUrl: createArtSvg('#6366F1', '#0F172A', '#22D3EE', 'MONOLITH'),
    durationMs: 224000,
    explicit: true,
    popularity: 88,
    releaseDate: '2026-01-09',
    visualEnergyHint: 0.78,
  },
];

export const DEMO_RECENTLY_PLAYED: RecentlyPlayedItem[] = DEMO_TRACKS.map((track, index) => ({
  id: `recent-${track.id}`,
  playedAt: new Date(Date.now() - (index + 1) * 18 * 60_000).toISOString(),
  track,
}));

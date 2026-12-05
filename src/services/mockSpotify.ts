import { LyricLine, RecentlyPlayedItem, SonoraPlaylist, TrackMetadata } from '@/types/sonora';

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
  {
    id: 'demo-5',
    uri: 'spotify:track:demo-5',
    title: 'Crimson Nocturne',
    artist: 'Soren Vale',
    artists: ['Soren Vale'],
    album: 'Nightfall Telemetry',
    albumArtUrl: createArtSvg('#E11D48', '#4C0519', '#FB7185', 'NOCTURNE'),
    durationMs: 214000,
    explicit: false,
    popularity: 86,
    releaseDate: '2026-03-18',
    visualEnergyHint: 0.68,
  },
  {
    id: 'demo-6',
    uri: 'spotify:track:demo-6',
    title: 'Amber Drift',
    artist: 'Elara Finch',
    artists: ['Elara Finch'],
    album: 'Quiet Horizons',
    albumArtUrl: createArtSvg('#F59E0B', '#3B1E08', '#FDE68A', 'DRIFT'),
    durationMs: 256000,
    explicit: false,
    popularity: 75,
    releaseDate: '2025-09-29',
    visualEnergyHint: 0.44,
  },
];

export const DEMO_RECENTLY_PLAYED: RecentlyPlayedItem[] = DEMO_TRACKS.map((track, index) => ({
  id: `recent-${track.id}`,
  playedAt: new Date(Date.now() - (index + 1) * 18 * 60_000).toISOString(),
  track,
}));

export const DEMO_PLAYLISTS: SonoraPlaylist[] = [
  {
    id: 'pl-late-night',
    name: 'Late Night Vibes',
    description: 'Atmospheric synthscapes and nocturnal rhythms calibrated for low-light listening.',
    trackIds: ['demo-1', 'demo-5', 'demo-4'],
  },
  {
    id: 'pl-focus-flow',
    name: 'Focus Flow',
    description: 'Deep, weightless instrumentals and steady ambient textures for uninterrupted focus.',
    trackIds: ['demo-3', 'demo-6', 'demo-1'],
  },
  {
    id: 'pl-road-trip',
    name: 'Road Trip',
    description: 'High-momentum electronic anthems and wide-horizon grooves.',
    trackIds: ['demo-2', 'demo-4', 'demo-5', 'demo-6'],
  },
];

export const DEMO_LYRICS_MAP: Record<string, LyricLine[]> = {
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
  'demo-5': [
    { timeMs: 0, text: 'Ruby silhouettes along the midnight avenue' },
    { timeMs: 6200, text: 'Heartbeats counting down the crimson hour' },
    { timeMs: 13200, text: 'Signals flicker through the rain-lit glass' },
    { timeMs: 20500, text: 'Stay until the skyline turns to gold' },
    { timeMs: 28000, text: 'Lost inside the crimson nocturne' },
  ],
  'demo-6': [
    { timeMs: 0, text: 'Warm amber settles on the quiet lake' },
    { timeMs: 6800, text: 'Paper lanterns rising through the dusk' },
    { timeMs: 14200, text: 'Every note becomes a gentle tide' },
    { timeMs: 22000, text: 'Let the evening carry us away' },
  ],
};

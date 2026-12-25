import { AppWindow, Atom, BookOpen, CreditCard, Disc3, Droplets, Flame, Globe2, Image, Leaf, MicVocal, Newspaper, Orbit, Shield, Sparkles, Star, Terminal, Type, WandSparkles, Waves, Zap } from 'lucide-react';
import type { VisualizerMode } from '@/types/cleflyric';

export interface ThemeDefinition {
  id: VisualizerMode;
  label: string;
  shortLabel: string;
  title: string;
  subtitle: string;
  description: string;
  tags: string[];
  tintClass: string;
  icon: typeof Sparkles;
  supportsLyricsOverlay: boolean;
  supportsAudioReactivity: boolean;
  performanceCost: 'low' | 'medium' | 'high';
}

type ThemeDefinitionSeed = Omit<ThemeDefinition, 'supportsLyricsOverlay' | 'supportsAudioReactivity' | 'performanceCost'>;

const THEME_DEFINITIONS: ThemeDefinitionSeed[] = [
  {
    id: 'ambient',
    label: 'Ambient',
    shortLabel: 'Ambient',
    title: 'AMBIENT',
    subtitle: 'Organic Aurora Mist & Silk Ribbons',
    description:
      'A calming, weightless atmosphere of flowing aurora curtains, translucent silk ribbons, and bioluminescent bokeh orbs.',
    tags: ['Aurora Shader', 'Silk Ribbons', 'Meditative'],
    tintClass: 'from-violet-600/18 via-indigo-900/10 to-transparent',
    icon: Leaf,
  },
  {
    id: 'party',
    label: 'Party',
    shortLabel: 'Party',
    title: 'PARTY',
    subtitle: 'Neon Particle Vortex & Dynamic Lighting',
    description:
      'High-energy geometric torus knots, orbiting neon point lights, and a luminous particle vortex built for vibrant motion.',
    tags: ['Neon Vortex', 'Dynamic Lights', 'High Energy'],
    tintClass: 'from-fuchsia-600/18 via-blue-700/10 to-transparent',
    icon: Zap,
  },
  {
    id: 'lyrics',
    label: 'Lyrics',
    shortLabel: 'Lyrics',
    title: 'LYRICS',
    subtitle: 'Cinematic Typography & Nebula Backdrop',
    description:
      'Large, centered expressive typography set against a slow-moving GLSL nebula ribbon with synced highlighting.',
    tags: ['Editorial Type', 'Nebula Shader', 'Focused'],
    tintClass: 'from-sky-500/16 via-indigo-900/10 to-transparent',
    icon: MicVocal,
  },
  {
    id: 'star',
    label: 'Star',
    shortLabel: 'Star',
    title: 'STAR',
    subtitle: 'Spiral Galaxy, Shooting Stars & Constellations',
    description:
      'A deep-space spiral galaxy where shooting stars fall on song beats and constellation lyrics adapt to each track.',
    tags: ['Galaxy', 'Shooting Stars', 'Constellations'],
    tintClass: 'from-rose-500/16 via-indigo-900/10 to-transparent',
    icon: Star,
  },
  {
    id: 'universe',
    label: '3D Universe',
    shortLabel: '3D',
    title: '3D UNIVERSE',
    subtitle: 'Iridescent Ribbons & Glowing Atmosphere',
    description:
      'An atmospheric 3D space featuring sweeping iridescent light ribbons, an eclipsed planet orb, and luminous motes.',
    tags: ['Iridescent GLSL', '3D Ribbons', 'Cinematic Camera'],
    tintClass: 'from-cyan-500/16 via-violet-800/10 to-transparent',
    icon: Globe2,
  },
  {
    id: 'particle-dissolve',
    label: 'Particle Dissolve',
    shortLabel: 'Dissolve',
    title: 'PARTICLE DISSOLVE',
    subtitle: 'Turbulent Stardust & Kinetic Typography',
    description:
      'Bold wide-tracked lyrics floating in a swirling cyan and violet particle field that dissolves on every line change.',
    tags: ['Kinetic Type', 'Particle Flow', 'Beat Sync'],
    tintClass: 'from-cyan-500/20 via-violet-800/15 to-transparent',
    icon: Sparkles,
  },
  {
    id: 'watercolor',
    label: 'Watercolor',
    shortLabel: 'Watercolor',
    title: 'WATERCOLOR SPLASH',
    subtitle: 'Painterly Pigment Blooms & Brush Script',
    description:
      'Organic violet, magenta, and teal watercolor washes blooming across textured paper with expressive script lyrics.',
    tags: ['Pigment Bloom', 'Brush Script', 'Artistic'],
    tintClass: 'from-fuchsia-500/20 via-sky-500/12 to-transparent',
    icon: Droplets,
  },
  {
    id: 'scrapbook',
    label: 'Scrapbook',
    shortLabel: 'Scrapbook',
    title: 'VINTAGE SCRAPBOOK',
    subtitle: 'Journal Paper & Cut-Out Word Tiles',
    description:
      'Warm ruled journal pages, washi tape accents, and cut-out magazine word tiles that pop in with each synced lyric.',
    tags: ['Collage Type', 'Vintage Journal', 'Nostalgic'],
    tintClass: 'from-amber-500/20 via-rose-500/10 to-transparent',
    icon: BookOpen,
  },
  {
    id: 'kinetic-flow',
    label: 'Kinetic Flow',
    shortLabel: 'Kinetic',
    title: 'KINETIC FLOW',
    subtitle: 'Beat-Flowing Edge Light & Multi-Direction Kinetic Words',
    description:
      'Full-bleed album atmosphere framed by beat-reactive flowing perimeter light comets, directional warp streaks, and multi-direction emoji-shaped kinetic words.',
    tags: ['Edge Light', 'Word Motion', 'Emoji Kinetics'],
    tintClass: 'from-rose-500/20 via-amber-500/12 to-transparent',
    icon: Flame,
  },
  {
    id: 'glyph-motion',
    label: 'Glyph Motion',
    shortLabel: 'Glyph',
    title: 'GLYPH MOTION',
    subtitle: 'Neon Lyrics & Solid Inline Glyphs',
    description: 'Artwork-tinted words and silhouettes reveal together on OLED black, then sweep away on the next phrase.',
    tags: ['Kinetic Type', 'Inline Glyphs', 'Beat Sync'],
    tintClass: 'from-rose-500/20 via-red-900/10 to-transparent',
    icon: Type,
  },
  {
    id: 'neon-cards',
    label: 'Neon Cards',
    shortLabel: 'Neon Cards',
    title: 'NEON CARDS',
    subtitle: 'OLED Perimeter Bezel & Dark iOS Lyric Cards',
    description:
      'Pitch-black OLED void framed by a beat-reactive neon bezel, cycling lyrics through glowing Apple Pay, iMessage, and reaction cards.',
    tags: ['OLED Neon', 'iOS Cards', 'Beat Bezel'],
    tintClass: 'from-violet-600/24 via-fuchsia-600/14 to-transparent',
    icon: CreditCard,
  },
  {
    id: 'dj',
    label: 'DJ Mode',
    shortLabel: 'DJ',
    title: 'DJ MODE',
    subtitle: 'Dual Turntable Decks, Live Mixer & VU Meters',
    description:
      'Flagship club DJ console with spinning vinyl platters, interactive waveform scrubbing, 3-band EQ knobs, LED VU meters, crossfader, and live FX pads.',
    tags: ['Turntables', 'Live Mixer', 'FX Pads'],
    tintClass: 'from-fuchsia-600/24 via-cyan-500/16 to-transparent',
    icon: Disc3,
  },
  {
    id: 'constellation-wave',
    label: 'Constellation Wave',
    shortLabel: 'Wave Atlas',
    title: 'CONSTELLATION WAVE',
    subtitle: 'Glassy Water Album Art & Lyric Star Chart',
    description: 'Your live album cover ripples behind frosted wet glass while each sung word forms a glowing star-chart constellation beneath the gliding reticle.',
    tags: ['Glass Water', 'Album Cover', 'Star Chart'],
    tintClass: 'from-stone-300/24 via-slate-400/14 to-transparent',
    icon: Waves,
  },
  {
    id: 'plasma-wave',
    label: 'Plasma Wave',
    shortLabel: 'Plasma',
    title: 'PLASMA WAVE',
    subtitle: 'Cyan-to-Magenta Audio Smoke Shader',
    description:
      'Real-time domain-warped GLSL plasma smoke wave with an incandescent cyan core blooming into royal violet and neon magenta edges on every beat.',
    tags: ['WebGL Shader', 'Smoke Wave', 'Audio Reactive'],
    tintClass: 'from-cyan-500/24 via-fuchsia-500/18 to-transparent',
    icon: Waves,
  },
  {
    id: 'doom',
    label: 'Doom',
    shortLabel: 'Doom',
    title: 'DOOM',
    subtitle: 'Armored Emerald Mist, Hex Lattice & Arcane Rings',
    description:
      'Latverian emerald-and-obsidian WebGL mist with a shimmering armored hex grid, counter-rotating arcane rings, rising lime-gold embers, and synced lyrics.',
    tags: ['Emerald Shader', 'Arcane Rings', 'Synced Lyrics'],
    tintClass: 'from-emerald-500/24 via-lime-500/14 to-transparent',
    icon: Shield,
  },
  {
    id: 'lyric-cover',
    label: 'Lyric Cover',
    shortLabel: 'Lyric Art',
    title: 'LYRIC COVER',
    subtitle: 'Floating Album Cover Formed by Flying Lyrics',
    description:
      'A levitating album cover in deep space assembled live as lyrics fly in from every direction and lock into the artwork from 0% to 100%.',
    tags: ['360° Fly-In', 'Floating Cover', 'Lyric Mosaic'],
    tintClass: 'from-amber-500/20 via-fuchsia-600/16 to-cyan-500/12',
    icon: Image,
  },
  {
    id: 'desktop-editorial',
    label: 'Editorial OS',
    shortLabel: 'Editorial OS',
    title: 'EDITORIAL OS',
    subtitle: '3D Desktop Windows, Broadsheet & Route Maps',
    description:
      'Fast-cutting 3D camera gliding through calendar popups, browser lyrics, social notes, newsprint spreads, and live street maps.',
    tags: ['Desktop UI', 'Daily Drop', '3D Camera'],
    tintClass: 'from-sky-500/20 via-amber-500/12 to-transparent',
    icon: Newspaper,
  },
  {
    id: 'studio-ui',
    label: 'Studio UI',
    shortLabel: 'Studio UI',
    title: 'STUDIO UI',
    subtitle: 'Figma Selection, Freeform Canvas & Kinetic Montages',
    description:
      'High-contrast studio light and obsidian UI scenes featuring Figma bounding boxes, GPS navigation, camera viewfinders, and word drums.',
    tags: ['Figma Kinetic', 'Freeform', 'Apple UI'],
    tintClass: 'from-indigo-500/20 via-violet-500/15 to-transparent',
    icon: AppWindow,
  },
  {
    id: 'code-ide',
    label: 'Code Terminal',
    shortLabel: 'Code Term',
    title: 'CODE TERMINAL',
    subtitle: 'Cyberpunk IDE, CRT Matrix Rain & Beat-Reactive Live Shell',
    description:
      'Fuses a 3D-tilted phosphor code editor with a live CRT terminal, falling song-lyric matrix rain, real-time audio oscilloscope, syntax autocomplete, and interactive crash alerts.',
    tags: ['Cyber IDE + Shell', 'CRT Matrix', 'Live Oscilloscope'],
    tintClass: 'from-emerald-500/22 via-violet-600/18 to-cyan-500/14',
    icon: Terminal,
  },
  {
    id: 'orbit-kinetic',
    label: 'Orbit Kinetic',
    shortLabel: 'Orbit',
    title: 'ORBIT KINETIC',
    subtitle: '3D Orbital Rings, Poster Type & Metro Track',
    description:
      'Full-bleed atmospheric artwork behind oversized condensed poster lyrics, rotating 3D elliptical word rings, and horizontal station tracks.',
    tags: ['Orbital Rings', 'Metro Track', 'Poster Type'],
    tintClass: 'from-red-600/22 via-rose-500/12 to-transparent',
    icon: Orbit,
  },
  {
    id: 'hogwarts',
    label: 'Hogwarts',
    shortLabel: 'Hogwarts',
    title: 'HOGWARTS',
    subtitle: '3D Hogwarts Castle, House Crests & Spellcraft',
    description:
      'A living 3D Hogwarts Castle with Hedwig, floating candles, and flowing spell energy — randomly sorting each song into Gryffindor, Slytherin, Ravenclaw, or Hufflepuff with authentic crests.',
    tags: ['3D Castle', '4 Houses', 'Spell Energy'],
    tintClass: 'from-amber-500/22 via-red-800/14 to-emerald-900/10',
    icon: WandSparkles,
  },
  {
    id: 'periodic-table',
    label: 'Periodic Table',
    shortLabel: 'Elements',
    title: 'ELEMENTAL',
    subtitle: 'Atomic Orbitals, Audio Spectrum Matrix & Element-Fused Lyrics',
    description:
      'A live 118-element audio-reactive matrix and 3D Bohr orbital visualizer where the playing lyric fuses with real periodic table tiles.',
    tags: ['Element Lyrics', '118-Tile Matrix', 'Bohr Orbitals'],
    tintClass: 'from-cyan-400/20 via-emerald-500/10 to-transparent',
    icon: Atom,
  },
  {
    id: 'nucleosynthesis',
    label: 'Nucleosynthesis',
    shortLabel: 'Nucleo',
    title: 'NUCLEOSYNTHESIS',
    subtitle: 'Stellar Forge, Real-Shell 3D Atoms & Conservation of Matter',
    description:
      'Deep inside a star where lyrics are forged from spiraling stardust, surrounded by real-shell 3D electron orbitals and space-bending shockwaves.',
    tags: ['Stellar Forge', '3D GPU Particles', 'Real Shells'],
    tintClass: 'from-amber-400/20 via-cyan-500/14 to-transparent',
    icon: Sparkles,
  },
];

const LYRIC_OVERLAY_MODES = new Set<VisualizerMode>([
  'glyph-motion',
  'party', 'star', 'particle-dissolve', 'watercolor', 'scrapbook', 'kinetic-flow',
  'neon-cards', 'constellation-wave', 'plasma-wave', 'doom', 'lyric-cover', 'desktop-editorial', 'studio-ui', 'code-ide',
  'orbit-kinetic', 'hogwarts', 'periodic-table', 'nucleosynthesis',
]);
const AUDIO_REACTIVE_MODES = new Set<VisualizerMode>([
  'glyph-motion',
  'ambient', 'party', 'lyrics', 'star', 'universe', 'particle-dissolve', 'watercolor', 'scrapbook', 'kinetic-flow',
  'neon-cards', 'dj', 'constellation-wave', 'plasma-wave', 'doom', 'lyric-cover', 'code-ide', 'hogwarts', 'periodic-table', 'nucleosynthesis',
]);
const HIGH_COST_MODES = new Set<VisualizerMode>([
  'party', 'universe', 'hogwarts', 'dj', 'periodic-table', 'nucleosynthesis', 'desktop-editorial',
]);
const LOW_COST_MODES = new Set<VisualizerMode>([
  'glyph-motion',
  'lyrics', 'watercolor', 'scrapbook', 'studio-ui',
]);

export const THEME_REGISTRY: ThemeDefinition[] = THEME_DEFINITIONS.map((theme) => ({
  ...theme,
  supportsLyricsOverlay: LYRIC_OVERLAY_MODES.has(theme.id),
  supportsAudioReactivity: AUDIO_REACTIVE_MODES.has(theme.id),
  performanceCost: HIGH_COST_MODES.has(theme.id)
    ? 'high'
    : LOW_COST_MODES.has(theme.id)
      ? 'low'
      : 'medium',
}));

export const THEME_BY_ID: Record<VisualizerMode, ThemeDefinition> = Object.fromEntries(
  THEME_REGISTRY.map((t) => [t.id, t])
) as Record<VisualizerMode, ThemeDefinition>;

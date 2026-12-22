import type { ArtworkPalette, TrackMetadata } from '@/types/cleflyric';
import { hashSeed, TimedLine } from '@/utils/lyricTimeline';
import type { SongVibeProfile } from '@/utils/songVibe';
import { hexToRgb } from '@/utils/starBeat';

export type SongWorld =
  | 'love'
  | 'night-city'
  | 'cosmos'
  | 'fire-rebel'
  | 'rain-heartbreak'
  | 'journey'
  | 'money-flex';

export type LyricSubject =
  | 'blood-moon'
  | 'starry-cosmos'
  | 'sun-sunrise'
  | 'fire-inferno'
  | 'ocean-waves'
  | 'rain-tears'
  | 'storm-lightning'
  | 'heart-passion'
  | 'broken-heart'
  | 'rose-bloom'
  | 'crown-royalty'
  | 'diamond-luxury'
  | 'city-skyline'
  | 'car-highway'
  | 'wings-flight'
  | 'eye-gaze'
  | 'clock-time'
  | 'ghost-shadow'
  | 'music-sound'
  | 'phone-message'
  | 'world-earth'
  | 'sword-battle'
  | 'butterfly-dream'
  | 'mountain-peak'
  | 'forest-night'
  | 'drink-party'
  | 'key-lock'
  | 'hand-hold'
  | 'skull-rebel'
  | 'paper-letter'
  | 'compass-search'
  | 'aurora-vibe';

export type LyricMotif =
  | 'moon-eclipse'
  | 'fire-flame'
  | 'heart-love'
  | 'rain-storm'
  | 'globe-world'
  | 'road-location'
  | 'time-schedule'
  | 'social-people'
  | 'message-voice'
  | 'money-action'
  | 'abstract';

export type MapPaletteTheme =
  | 'daylight-mint'
  | 'midnight-navy'
  | 'desert-amber'
  | 'cyber-slate'
  | 'rose-dusk';

export type MapTopology =
  | 'coastal-bay'
  | 'city-grid'
  | 'roundabout-paris'
  | 'alpine-switchback'
  | 'desert-canyon'
  | 'island-bridges';

export type AmbientCanvasEffect =
  | 'rain'
  | 'embers'
  | 'stars'
  | 'bokeh'
  | 'waves'
  | 'grid-eq'
  | 'shards';

export type NeonCardArchetype =
  | 'transit-pass'
  | 'confirm-sheet'
  | 'imessage-stack'
  | 'heart-pill'
  | 'mesh-card';

export type EditorialScene =
  | 'calendar-popup'
  | 'desktop-browser'
  | 'notes-row'
  | 'daily-drop'
  | 'dark-search'
  | 'vector-map';

export type StudioScene =
  | 'figma-box'
  | 'gps-nav'
  | 'camera-wall'
  | 'freeform-canvas'
  | 'drum-picker'
  | 'imessage-composer';

export interface MapRegionConfig {
  city: string;
  streetA: string;
  streetB: string;
  landmark: string;
  routeCodeA: string;
  routeCodeB: string;
}

export interface SongLyricIdentity {
  seed: number;
  world: SongWorld;
  worldLabel: string;
  accentHex: string;
  secondaryHex: string;
  neonRgb: [number, number, number];
  neonSecondaryRgb: [number, number, number];
  surfaceStyle: 'noir' | 'warm-editorial' | 'cool-studio' | 'high-contrast';
  displayFont: string;
  newspaperMasthead: string;
  newspaperPaperBg: string;
  newspaperDeskBg: string;
  newspaperInk: string;
  mapPalette: MapPaletteTheme;
  mapTopology: MapTopology;
  mapRegion: MapRegionConfig;
  ambientEffect: AmbientCanvasEffect;
  songTopSubjects: [LyricSubject, LyricSubject, LyricSubject];
  calendarTag: string;
  calendarSlot: string;
  fileSizeLabel: string;
  fileProfile: string;
}

export interface LineSemantics {
  subject: LyricSubject;
  subjectLabel: string;
  ambientEffect: AmbientCanvasEffect;
  motif: LyricMotif;
  heroWord: string;
  heroWordIndex: number;
  gpsTarget: string;
  fileName: string;
  actionBadge: string;
  intensity: number;
}

const WORLD_PATTERNS: Record<SongWorld, RegExp> = {
  love: /\b(love|heart|kiss|baby|darling|hold|touch|forever|yours|mine|together|you|arms|sweet|rose|pyaar|pyar|ishq|dil|mohabbat|jaan|sanam|humsafar|naina|tera|mera|saath|aashiqui)\b/g,
  'night-city':
    /\b(night|midnight|tonight|city|lights|neon|club|street|downtown|dark|darkness|party|shadow|smoke|late|raat|shahar|andhera|champagne|dance)\b/g,
  cosmos:
    /\b(moon|stars|star|sky|world|earth|universe|sun|galaxy|planet|orbit|eclipse|heaven|space|angel|clouds|taare|chaand|asmaan|sitare)\b/g,
  'fire-rebel':
    /\b(fire|burn|flame|aim|fight|war|wild|rage|battle|riot|power|break|gun|blood|storm|thunder|aag|jwal|junoon|shor|tez|banger)\b/g,
  'rain-heartbreak':
    /\b(rain|cry|tears|broken|alone|lonely|hurt|pain|miss|lost|empty|leave|never|goodbye|sorry|cold|ghost|dard|aansu|tanha|tanhai|judai|yaad|udaas|gham|alvida|khamoshi)\b/g,
  journey:
    /\b(road|drive|ride|way|away|far|home|map|miles|run|fly|wings|travel|go|escape|moving|destination|arrive|safar|raasta|manzil|door)\b/g,
  'money-flex':
    /\b(money|cash|pay|gold|diamond|crown|king|queen|win|won|rich|flex|ice|luxury|check|million|boss|paisa|sona|raja|baadshah|swag)\b/g,
};

interface SubjectRule {
  subject: LyricSubject;
  label: string;
  regex: RegExp;
  motif: LyricMotif;
  ambient: AmbientCanvasEffect;
  badge: string;
  ext: string;
}

const SUBJECT_RULES: readonly SubjectRule[] = [
  {
    subject: 'broken-heart',
    label: 'Broken Heart',
    regex: /\b(broken\s+heart|heartbreak|heart\s*ache|shattered|split\s+apart|tuta\s*dil|dil\s*tuta|bewafa|judai|betray)\b/,
    motif: 'rain-storm',
    ambient: 'rain',
    badge: 'HEARTBREAK',
    ext: '.raw',
  },
  {
    subject: 'blood-moon',
    label: 'Blood Moon',
    regex: /\b(blood\s+moon|moon|moonlight|lunar|eclipse|crescent|chaand|chaandni|mahtab)\b/,
    motif: 'moon-eclipse',
    ambient: 'stars',
    badge: 'LUNAR SIGNAL',
    ext: '.raw',
  },
  {
    subject: 'storm-lightning',
    label: 'Thunderstorm',
    regex: /\b(storm|thunder|lightning|electric|shock|bolt|tempest|toofan|bijli)\b/,
    motif: 'rain-storm',
    ambient: 'rain',
    badge: 'STORM ALERT',
    ext: '.tiff',
  },
  {
    subject: 'rain-tears',
    label: 'Midnight Rain',
    regex: /\b(rain|raindrop|tears|cry|crying|wept|drown|soak|baarishein|baarish|barsaat|aansu|rona)\b/,
    motif: 'rain-storm',
    ambient: 'rain',
    badge: 'WEATHER ALERT',
    ext: '.tiff',
  },
  {
    subject: 'fire-inferno',
    label: 'Wildfire',
    regex: /\b(fire|burn|burning|flame|flames|blaze|inferno|ash|ashes|spark|heat|aag|shola|jalna|jalti)\b/,
    motif: 'fire-flame',
    ambient: 'embers',
    badge: 'IGNITION',
    ext: '.mov',
  },
  {
    subject: 'ocean-waves',
    label: 'Ocean Tide',
    regex: /\b(ocean|sea|wave|waves|tide|water|river|shore|beach|deep\s+blue|samandar|dariya|lehar|paani)\b/,
    motif: 'rain-storm',
    ambient: 'waves',
    badge: 'HIGH TIDE',
    ext: '.mov',
  },
  {
    subject: 'sun-sunrise',
    label: 'Golden Horizon',
    regex: /\b(sun|sunshine|sunrise|sunset|dawn|morning|golden\s+hour|daylight|rays|sooraj|subah|dhoop|savera)\b/,
    motif: 'globe-world',
    ambient: 'bokeh',
    badge: 'DAYBREAK',
    ext: '.heic',
  },
  {
    subject: 'starry-cosmos',
    label: 'Starlight',
    regex: /\b(star|stars|galaxy|cosmos|nebula|constellation|universe|space|comet|meteor|taare|sitare|aasmaan|falak)\b/,
    motif: 'moon-eclipse',
    ambient: 'stars',
    badge: 'COSMIC',
    ext: '.raw',
  },
  {
    subject: 'rose-bloom',
    label: 'Velvet Rose',
    regex: /\b(rose|roses|flower|flowers|petal|petals|bloom|garden|bouquet|thorn|gulab|phool|kali)\b/,
    motif: 'heart-love',
    ambient: 'bokeh',
    badge: 'BOTANICAL',
    ext: '.heic',
  },
  {
    subject: 'heart-passion',
    label: 'Heartbeat',
    regex: /\b(love|heart|kiss|darling|baby|sweetheart|romance|passion|adore|pyaar|pyar|ishq|dil|mohabbat|jaan|sanam)\b/,
    motif: 'heart-love',
    ambient: 'bokeh',
    badge: 'HEARTBEAT',
    ext: '.heic',
  },
  {
    subject: 'crown-royalty',
    label: 'Royal Crown',
    regex: /\b(crown|king|queen|throne|royal|reign|empire|kingdom|rule|palace|raja|rani|baadshah|taaj)\b/,
    motif: 'money-action',
    ambient: 'shards',
    badge: 'CROWNED',
    ext: '.pass',
  },
  {
    subject: 'diamond-luxury',
    label: 'Diamond Cut',
    regex: /\b(diamond|diamonds|gold|golden|silver|platinum|jewel|gem|ice|cash|money|million|rich|luxury|paisa|sona|heera)\b/,
    motif: 'money-action',
    ambient: 'shards',
    badge: 'VERIFIED',
    ext: '.pass',
  },
  {
    subject: 'city-skyline',
    label: 'Neon Skyline',
    regex: /\b(city|town|skyline|skyscraper|downtown|street|streets|avenue|alley|lights|neon|tower|shahar|gali|bazaar)\b/,
    motif: 'road-location',
    ambient: 'grid-eq',
    badge: 'METRO',
    ext: '.png',
  },
  {
    subject: 'car-highway',
    label: 'Midnight Drive',
    regex: /\b(car|drive|driving|ride|riding|highway|freeway|wheel|speed|fast|race|engine|headlights|gaadi|sadak|raasta)\b/,
    motif: 'road-location',
    ambient: 'grid-eq',
    badge: 'IN TRANSIT',
    ext: '.gpx',
  },
  {
    subject: 'wings-flight',
    label: 'Open Wings',
    regex: /\b(wings|wing|fly|flying|flight|soar|bird|angel|angels|feather|skyward|parindey|pankh|udna|firishta)\b/,
    motif: 'globe-world',
    ambient: 'stars',
    badge: 'AIRBORNE',
    ext: '.usdz',
  },
  {
    subject: 'eye-gaze',
    label: 'Focused Gaze',
    regex: /\b(eye|eyes|gaze|stare|vision|blind|sight|peek|glimpse|naina|aankh|aankhein|nazar|nigah)\b/,
    motif: 'social-people',
    ambient: 'bokeh',
    badge: 'OPTIC',
    ext: '.png',
  },
  {
    subject: 'clock-time',
    label: 'Midnight Clock',
    regex: /\b(time|clock|hour|hours|minute|seconds|midnight|forever|tomorrow|yesterday|late|early|moment|waqt|samay|pal|ghadi)\b/,
    motif: 'time-schedule',
    ambient: 'grid-eq',
    badge: 'SCHEDULED',
    ext: '.ics',
  },
  {
    subject: 'ghost-shadow',
    label: 'Phantom',
    regex: /\b(ghost|shadow|shadows|phantom|haunt|spirit|hollow|dark|darkness|invisible|fade|saaya|andhera|bhoot|khamosh)\b/,
    motif: 'moon-eclipse',
    ambient: 'stars',
    badge: 'SIGNAL LOST',
    ext: '.raw',
  },
  {
    subject: 'music-sound',
    label: 'Soundwave',
    regex: /\b(music|song|melody|rhythm|beat|bass|tempo|sing|singing|chorus|vinyl|radio|stereo|geet|sangeet|dhun|taal)\b/,
    motif: 'message-voice',
    ambient: 'grid-eq',
    badge: 'AUDIO',
    ext: '.m4a',
  },
  {
    subject: 'phone-message',
    label: 'Direct Signal',
    regex: /\b(phone|call|text|message|ring|voicemail|screen|reply|talk|whisper|tell|say|baat|awaz|pukar)\b/,
    motif: 'message-voice',
    ambient: 'grid-eq',
    badge: 'VOICE NOTE',
    ext: '.m4a',
  },
  {
    subject: 'world-earth',
    label: 'Whole World',
    regex: /\b(world|earth|planet|globe|nations|horizon|everywhere|duniya|jahaan|zameen)\b/,
    motif: 'globe-world',
    ambient: 'stars',
    badge: 'WORLDWIDE',
    ext: '.usdz',
  },
  {
    subject: 'sword-battle',
    label: 'Target Aim',
    regex: /\b(aim|shoot|battle|war|fight|sword|blade|shield|armor|victory|strike|target|jung|talwar|nishana|jeet)\b/,
    motif: 'fire-flame',
    ambient: 'embers',
    badge: 'FRONTLINE',
    ext: '.mov',
  },
  {
    subject: 'butterfly-dream',
    label: 'Lucid Dream',
    regex: /\b(butterfly|butterflies|dream|dreams|dreaming|fantasy|wonder|magic|illusion|titli|khwab|sapna|jaadu)\b/,
    motif: 'heart-love',
    ambient: 'bokeh',
    badge: 'DREAMSTATE',
    ext: '.heic',
  },
  {
    subject: 'mountain-peak',
    label: 'Summit Peak',
    regex: /\b(mountain|mountains|peak|summit|hill|cliff|valley|climb|edge|stone|rock|pahad|parvat|choti)\b/,
    motif: 'road-location',
    ambient: 'stars',
    badge: 'ELEVATION',
    ext: '.gpx',
  },
  {
    subject: 'forest-night',
    label: 'Wild Woods',
    regex: /\b(forest|woods|trees|tree|jungle|leaf|leaves|wilderness|pine|branch|jangal|ped|patte)\b/,
    motif: 'moon-eclipse',
    ambient: 'stars',
    badge: 'WOODLAND',
    ext: '.raw',
  },
  {
    subject: 'drink-party',
    label: 'Afterhours',
    regex: /\b(party|club|champagne|wine|drink|glass|toast|tequila|vodka|bottle|disco|dance|daaru|jaam|nasha|jashn)\b/,
    motif: 'social-people',
    ambient: 'bokeh',
    badge: 'AFTERHOURS',
    ext: '.mov',
  },
  {
    subject: 'key-lock',
    label: 'Secret Key',
    regex: /\b(key|lock|locked|door|open|secret|chain|cage|free|escape|prison|chaabi|taala|darwaza|raaz)\b/,
    motif: 'money-action',
    ambient: 'shards',
    badge: 'UNLOCKED',
    ext: '.pass',
  },
  {
    subject: 'hand-hold',
    label: 'Touch & Hold',
    regex: /\b(hand|hands|hold|holding|touch|reach|fingers|embrace|arms|grab|haath|thaam|chhoo|baahon)\b/,
    motif: 'heart-love',
    ambient: 'bokeh',
    badge: 'CLOSE',
    ext: '.heic',
  },
  {
    subject: 'skull-rebel',
    label: 'Outlaw',
    regex: /\b(rebel|outlaw|devil|demon|sin|poison|venom|danger|wild|savage|skull|bones|villain|shaitan|zeher|khatra)\b/,
    motif: 'fire-flame',
    ambient: 'embers',
    badge: 'WARNING',
    ext: '.mov',
  },
  {
    subject: 'paper-letter',
    label: 'Written Note',
    regex: /\b(letter|paper|page|write|ink|story|book|poem|word|words|memory|note|khat|kitaab|alfaaz|kahani|yaad)\b/,
    motif: 'message-voice',
    ambient: 'bokeh',
    badge: 'ARCHIVE',
    ext: '.txt',
  },
  {
    subject: 'compass-search',
    label: 'Wayfinder',
    regex: /\b(compass|map|north|south|lost|search|find|direction|wander|path|destination|manzil|disha|khoj)\b/,
    motif: 'road-location',
    ambient: 'grid-eq',
    badge: 'NAVIGATE',
    ext: '.gpx',
  },
];

const SUBJECT_BY_ID: Record<LyricSubject, Omit<SubjectRule, 'regex'>> = {
  ...(Object.fromEntries(SUBJECT_RULES.map((r) => [r.subject, r])) as unknown as Record<
    Exclude<LyricSubject, 'aurora-vibe'>,
    Omit<SubjectRule, 'regex'>
  >),
  'aurora-vibe': {
    subject: 'aurora-vibe',
    label: 'Aurora Drift',
    motif: 'abstract',
    ambient: 'bokeh',
    badge: 'SPOTLIGHT',
    ext: '.raw',
  },
};

const STOPWORDS = new Set([
  'i', 'me', 'my', 'im', "i'm", 'ive', "i've", 'you', 'your', 'youre', "you're", 'we', 'us', 'our',
  'they', 'them', 'their', 'he', 'she', 'it', 'its', "it's", 'a', 'an', 'the', 'and', 'or', 'but',
  'in', 'on', 'at', 'to', 'of', 'for', 'with', 'by', 'from', 'as', 'is', 'am', 'are', 'was', 'were',
  'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
  'can', 'cant', "can't", 'wont', "won't", 'dont', "don't", 'not', 'no', 'so', 'then', 'than', 'that',
  'this', 'these', 'those', 'what', 'when', 'where', 'who', 'why', 'how', 'all', 'just', 'bout', 'out',
  'up', 'down', 'if', 'oh', 'yeah', 'ooh', 'uh', 'na', 'la', 'tu', 'main', 'mein', 'ko', 'ka', 'ki',
  'ke', 'se', 'hai', 'ho', 'bhi', 'aur', 'par', 'pe',
]);

interface WorldPreset {
  label: string;
  accents: readonly string[];
  secondaries: readonly string[];
  surfaceStyle: SongLyricIdentity['surfaceStyle'];
  fonts: readonly string[];
  mastheads: readonly string[];
  paperBg: string;
  deskBg: string;
  ink: string;
  mapPalettes: readonly MapPaletteTheme[];
  mapTopologies: readonly MapTopology[];
  ambientEffect: AmbientCanvasEffect;
  defaultSubjects: readonly [LyricSubject, LyricSubject, LyricSubject];
  regions: readonly MapRegionConfig[];
  calendarTags: readonly string[];
  fileProfiles: readonly string[];
}

const WORLD_PRESETS: Record<SongWorld, WorldPreset> = {
  love: {
    label: 'Velvet Romance',
    accents: ['#FB7185', '#EC4899', '#E11D48'],
    secondaries: ['#A855F7', '#F472B6', '#C084FC'],
    surfaceStyle: 'warm-editorial',
    fonts: ["'Playfair Display', Georgia, serif", "'Syne', sans-serif"],
    mastheads: ['THE VELVET HERALD', 'SUNDAY ROMANTICS', 'HEARTLINE CHRONICLE'],
    paperBg: '#f9f0ee',
    deskBg: 'repeating-linear-gradient(90deg, #28161c 0px, #311b22 18px, #211217 36px)',
    ink: '#1f1216',
    mapPalettes: ['rose-dusk', 'daylight-mint'],
    mapTopologies: ['roundabout-paris', 'island-bridges', 'coastal-bay'],
    ambientEffect: 'bokeh',
    defaultSubjects: ['heart-passion', 'rose-bloom', 'hand-hold'],
    regions: [
      { city: 'Paris, FR', streetA: 'Rue des Rosiers', streetB: 'Pont Marie', landmark: 'Jardin Secret', routeCodeA: 'R14', routeCodeB: 'L08' },
      { city: 'Venice, IT', streetA: 'Via Amore', streetB: 'Canal Grande', landmark: 'Ponte Rialto', routeCodeA: 'V02', routeCodeB: 'C19' },
    ],
    calendarTags: ['Late Rendezvous', 'Heartline Session', 'Two of Us'],
    fileProfiles: ['RAW • Warm Grain', 'Master • 24-bit', 'Studio Reel'],
  },
  'night-city': {
    label: 'Midnight Neon',
    accents: ['#A855F7', '#8B5CF6', '#C084FC'],
    secondaries: ['#22D3EE', '#EC4899', '#6366F1'],
    surfaceStyle: 'noir',
    fonts: ["'Syne', sans-serif", "'Plus Jakarta Sans', sans-serif"],
    mastheads: ['METRO DISPATCH', 'NIGHTLIFE WIRE', 'THE AFTERHOURS POST'],
    paperBg: '#ecebf2',
    deskBg: 'repeating-linear-gradient(90deg, #12121b 0px, #171724 18px, #0d0d14 36px)',
    ink: '#12121c',
    mapPalettes: ['midnight-navy', 'cyber-slate'],
    mapTopologies: ['city-grid', 'island-bridges', 'roundabout-paris'],
    ambientEffect: 'grid-eq',
    defaultSubjects: ['city-skyline', 'car-highway', 'drink-party'],
    regions: [
      { city: 'Tokyo, JP', streetA: 'Shibuya Crossing', streetB: 'Meiji Dori', landmark: 'Neon Tower', routeCodeA: 'M09', routeCodeB: 'N24' },
      { city: 'New York, US', streetA: 'Mercer St', streetB: 'Canal Ave', landmark: 'SoHo Loft', routeCodeA: 'B42', routeCodeB: 'D18' },
    ],
    calendarTags: ['Afterhours Cut', 'Midnight Cue', 'Club Check-In'],
    fileProfiles: ['OLED • 60fps', 'Night Master', 'Dolby Atmos'],
  },
  cosmos: {
    label: 'Astral Horizon',
    accents: ['#38BDF8', '#6366F1', '#22D3EE'],
    secondaries: ['#A78BFA', '#818CF8', '#F472B6'],
    surfaceStyle: 'cool-studio',
    fonts: ["'Syne', sans-serif", "'Playfair Display', Georgia, serif"],
    mastheads: ['THE ECLIPSE GAZETTE', 'ORBITAL OBSERVER', 'STELLAR EDITION'],
    paperBg: '#eef2f7',
    deskBg: 'repeating-linear-gradient(90deg, #101726 0px, #162033 18px, #0b111c 36px)',
    ink: '#0f172a',
    mapPalettes: ['midnight-navy', 'cyber-slate'],
    mapTopologies: ['alpine-switchback', 'coastal-bay', 'desert-canyon'],
    ambientEffect: 'stars',
    defaultSubjects: ['blood-moon', 'starry-cosmos', 'world-earth'],
    regions: [
      { city: 'Reykjavik, IS', streetA: 'Aurora Way', streetB: 'Skyline Blvd', landmark: 'Observatory Hill', routeCodeA: 'A01', routeCodeB: 'S88' },
      { city: 'Atacama, CL', streetA: 'Zenith Ridge', streetB: 'Nebula Pass', landmark: 'Star Array', routeCodeA: 'Z12', routeCodeB: 'K04' },
    ],
    calendarTags: ['Eclipse Window', 'Orbital Sync', 'Deep Sky'],
    fileProfiles: ['HDR • Wide Gamut', 'Spatial Audio', 'Telemetry 48k'],
  },
  'fire-rebel': {
    label: 'Crimson Ember',
    accents: ['#EF4444', '#F97316', '#F43F5E'],
    secondaries: ['#FACC15', '#FB7185', '#FB923C'],
    surfaceStyle: 'high-contrast',
    fonts: ["'Oswald', sans-serif", "'Syne', sans-serif"],
    mastheads: ['THE DAILY DROP', 'FRONTLINE PRESS', 'IGNITION WIRE'],
    paperBg: '#f4efe4',
    deskBg: 'repeating-linear-gradient(90deg, #231912 0px, #2b1f17 18px, #1d150f 36px)',
    ink: '#171310',
    mapPalettes: ['desert-amber', 'cyber-slate'],
    mapTopologies: ['desert-canyon', 'city-grid', 'alpine-switchback'],
    ambientEffect: 'embers',
    defaultSubjects: ['fire-inferno', 'sword-battle', 'skull-rebel'],
    regions: [
      { city: 'Kalinova Ridge', streetA: 'Ember Trail', streetB: 'Sector 7 Rd', landmark: 'Signal Tower', routeCodeA: 'E77', routeCodeB: 'F09' },
      { city: 'Seoul, KR', streetA: 'Gangnam Blvd', streetB: 'Seongsu Ave', landmark: 'Arena Gate', routeCodeA: 'S11', routeCodeB: 'X05' },
    ],
    calendarTags: ['Live Drop', 'High Voltage', 'Main Stage'],
    fileProfiles: ['Peak 140dB', '4K Broadcast', 'RAW • High Contrast'],
  },
  'rain-heartbreak': {
    label: 'Rainy Nocturne',
    accents: ['#38BDF8', '#60A5FA', '#818CF8'],
    secondaries: ['#94A3B8', '#A78BFA', '#2DD4BF'],
    surfaceStyle: 'cool-studio',
    fonts: ["'Playfair Display', Georgia, serif", "'Plus Jakarta Sans', sans-serif"],
    mastheads: ['THE SOLITUDE POST', 'RAINY DAY JOURNAL', 'BLUE HOUR PRESS'],
    paperBg: '#ebf0f5',
    deskBg: 'repeating-linear-gradient(90deg, #131a24 0px, #19222e 18px, #0e141c 36px)',
    ink: '#111827',
    mapPalettes: ['cyber-slate', 'midnight-navy'],
    mapTopologies: ['coastal-bay', 'island-bridges', 'city-grid'],
    ambientEffect: 'rain',
    defaultSubjects: ['rain-tears', 'broken-heart', 'ghost-shadow'],
    regions: [
      { city: 'London, UK', streetA: 'Thames Walk', streetB: 'Baker St', landmark: 'Waterloo Pier', routeCodeA: 'A32', routeCodeB: 'B14' },
      { city: 'Seattle, US', streetA: 'Rainier Ave', streetB: 'Pine St', landmark: 'Harbor Mist', routeCodeA: 'I05', routeCodeB: 'W99' },
    ],
    calendarTags: ['Quiet Hours', 'Blue Hour Note', 'Rain Check'],
    fileProfiles: ['Lossless • Soft', 'Mono Tape', 'Archive 24-bit'],
  },
  journey: {
    label: 'Open Road',
    accents: ['#10B981', '#0EA5E9', '#14B8A6'],
    secondaries: ['#FACC15', '#38BDF8', '#A78BFA'],
    surfaceStyle: 'warm-editorial',
    fonts: ["'Plus Jakarta Sans', sans-serif", "'Oswald', sans-serif"],
    mastheads: ['HORIZON CHRONICLE', 'THE TRANSIT GAZETTE', 'MILEPOST DAILY'],
    paperBg: '#f2efe6',
    deskBg: 'repeating-linear-gradient(90deg, #1f1a14 0px, #272119 18px, #17130f 36px)',
    ink: '#171916',
    mapPalettes: ['daylight-mint', 'desert-amber'],
    mapTopologies: ['alpine-switchback', 'coastal-bay', 'desert-canyon'],
    ambientEffect: 'waves',
    defaultSubjects: ['car-highway', 'mountain-peak', 'wings-flight'],
    regions: [
      { city: 'Big Sur, US', streetA: 'Pacific Coast Hwy', streetB: 'Bixby Creek Rd', landmark: 'Cliff Overlook', routeCodeA: 'CA1', routeCodeB: 'R101' },
      { city: 'Fontainebleau, FR', streetA: 'Rue Royale', streetB: 'Route Ronde', landmark: 'Rond-Point', routeCodeA: 'D606', routeCodeB: 'D152' },
    ],
    calendarTags: ['Departure Gate', 'Route Active', 'Next Stop'],
    fileProfiles: ['GPS Track • Live', 'Field Log', 'Stereo Wide'],
  },
  'money-flex': {
    label: 'Gold Standard',
    accents: ['#F59E0B', '#EAB308', '#FB923C'],
    secondaries: ['#10B981', '#A855F7', '#FDE047'],
    surfaceStyle: 'high-contrast',
    fonts: ["'Oswald', sans-serif", "'Playfair Display', Georgia, serif"],
    mastheads: ['THE LUXE LEDGER', 'CROWN STREET JOURNAL', 'GOLD EDITION'],
    paperBg: '#f6f1e3',
    deskBg: 'repeating-linear-gradient(90deg, #1e1810 0px, #271f15 18px, #16110b 36px)',
    ink: '#1a150c',
    mapPalettes: ['desert-amber', 'daylight-mint'],
    mapTopologies: ['island-bridges', 'city-grid', 'roundabout-paris'],
    ambientEffect: 'shards',
    defaultSubjects: ['crown-royalty', 'diamond-luxury', 'key-lock'],
    regions: [
      { city: 'Monaco, MC', streetA: 'Av. Monte-Carlo', streetB: 'Quai Antoine', landmark: 'Harbor Marina', routeCodeA: 'M01', routeCodeB: 'G24' },
      { city: 'Dubai, AE', streetA: 'Sheikh Zayed Rd', streetB: 'Boulevard Plaza', landmark: 'Crown Spire', routeCodeA: 'E11', routeCodeB: 'D92' },
    ],
    calendarTags: ['VIP Briefing', 'Priority Pass', 'Crown Reserve'],
    fileProfiles: ['24K Master', 'Lossless Pro', 'Studio Gold'],
  },
};

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
  );
}

function blendHex(hexA: string, hexB: string, weightA: number): string {
  const [ar, ag, ab] = hexToRgb(hexA, [139, 92, 246]);
  const [br, bg, bb] = hexToRgb(hexB, [168, 85, 247]);
  const wA = Math.min(1, Math.max(0, weightA));
  const wB = 1 - wA;
  return rgbToHex(ar * wA + br * wB, ag * wA + bg * wB, ab * wA + bb * wB);
}

function ensureVividRgb(rgb: [number, number, number], fallback: [number, number, number]): [number, number, number] {
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  if (max < 42) return fallback;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const scale = lum < 140 ? 172 / Math.max(48, lum) : 1.06;
  return [
    Math.min(255, Math.round(r * scale * 0.78 + fallback[0] * 0.22)),
    Math.min(255, Math.round(g * scale * 0.78 + fallback[1] * 0.22)),
    Math.min(255, Math.round(b * scale * 0.78 + fallback[2] * 0.22)),
  ];
}

const WORLDS_ORDER: readonly SongWorld[] = [
  'love',
  'night-city',
  'cosmos',
  'fire-rebel',
  'rain-heartbreak',
  'journey',
  'money-flex',
];

function matchConcreteSubject(lowerText: string): LyricSubject | null {
  for (const rule of SUBJECT_RULES) {
    if (rule.regex.test(lowerText)) {
      return rule.subject;
    }
  }
  return null;
}

export function analyzeSongLyricIdentity(
  track: TrackMetadata | null,
  lines: TimedLine[],
  palette: ArtworkPalette,
  vibe: SongVibeProfile
): SongLyricIdentity {
  const seedKey = `${track?.id || 'cleflyric'}::${track?.title || 'untitled'}::${track?.artist || ''}`;
  const seed = hashSeed(seedKey);

  const combinedText = [
    track?.title || '',
    track?.album || '',
    track?.artist || '',
    ...lines.slice(0, 60).map((l) => l.text),
  ]
    .join(' ')
    .toLowerCase();

  let bestWorld: SongWorld | null = null;
  let bestScore = 0;

  for (const w of WORLDS_ORDER) {
    const matches = combinedText.match(WORLD_PATTERNS[w]);
    const score = matches ? matches.length : 0;
    if (score > bestScore) {
      bestScore = score;
      bestWorld = w;
    }
  }

  if (!bestWorld || bestScore === 0) {
    if (vibe.mood === 'romantic') bestWorld = 'love';
    else if (vibe.mood === 'sad') bestWorld = 'rain-heartbreak';
    else if (vibe.mood === 'pop-party') bestWorld = seed % 2 === 0 ? 'fire-rebel' : 'night-city';
    else bestWorld = WORLDS_ORDER[seed % WORLDS_ORDER.length];
  }

  const preset = WORLD_PRESETS[bestWorld];

  // Tallies of concrete subjects across the whole song's lyrics + title
  const subjectCounts = new Map<LyricSubject, number>();
  const titleSubject = matchConcreteSubject(`${track?.title || ''} ${track?.album || ''}`.toLowerCase());
  if (titleSubject) {
    subjectCounts.set(titleSubject, 3);
  }
  for (let i = 0; i < lines.length; i++) {
    const matched = matchConcreteSubject(lines[i].text.toLowerCase());
    if (matched) {
      subjectCounts.set(matched, (subjectCounts.get(matched) ?? 0) + 1);
    }
  }

  const ranked = [...subjectCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([subj]) => subj);

  for (const fallbackSubj of preset.defaultSubjects) {
    if (ranked.length >= 3) break;
    if (!ranked.includes(fallbackSubj)) ranked.push(fallbackSubj);
  }
  const songTopSubjects: [LyricSubject, LyricSubject, LyricSubject] = [
    ranked[0] ?? preset.defaultSubjects[0],
    ranked[1] ?? preset.defaultSubjects[1],
    ranked[2] ?? preset.defaultSubjects[2],
  ];

  const worldAccent = preset.accents[seed % preset.accents.length];
  const worldSecondary = preset.secondaries[(seed >>> 3) % preset.secondaries.length];

  const accentHex = palette.primary ? blendHex(worldAccent, palette.primary, 0.65) : worldAccent;
  const secondaryHex = palette.accent ? blendHex(worldSecondary, palette.accent, 0.6) : worldSecondary;

  const neonRgb = ensureVividRgb(hexToRgb(accentHex, [192, 132, 252]), hexToRgb(worldAccent, [192, 132, 252]));
  const neonSecondaryRgb = ensureVividRgb(
    hexToRgb(secondaryHex, [217, 70, 239]),
    hexToRgb(worldSecondary, [217, 70, 239])
  );

  const startHour = 1 + (seed % 11);
  const startMin = (seed >>> 4) % 2 === 0 ? '30' : '00';
  const endHour = startHour + 1;
  const suffix = (seed >>> 5) % 2 === 0 ? 'pm' : 'am';

  const mbWhole = 84 + (seed % 410);
  const mbDec = (seed >>> 6) % 10;

  return {
    seed,
    world: bestWorld,
    worldLabel: preset.label,
    accentHex,
    secondaryHex,
    neonRgb,
    neonSecondaryRgb,
    surfaceStyle: preset.surfaceStyle,
    displayFont: preset.fonts[(seed >>> 2) % preset.fonts.length],
    newspaperMasthead: preset.mastheads[(seed >>> 4) % preset.mastheads.length],
    newspaperPaperBg: preset.paperBg,
    newspaperDeskBg: preset.deskBg,
    newspaperInk: preset.ink,
    mapPalette: preset.mapPalettes[(seed >>> 5) % preset.mapPalettes.length],
    mapTopology: preset.mapTopologies[(seed >>> 3) % preset.mapTopologies.length],
    mapRegion: preset.regions[(seed >>> 6) % preset.regions.length],
    ambientEffect: SUBJECT_BY_ID[songTopSubjects[0]]?.ambient ?? preset.ambientEffect,
    songTopSubjects,
    calendarTag: preset.calendarTags[(seed >>> 7) % preset.calendarTags.length],
    calendarSlot: `${startHour}:${startMin} – ${endHour}:${startMin}${suffix}`,
    fileSizeLabel: `${mbWhole}.${mbDec} MB`,
    fileProfile: preset.fileProfiles[(seed >>> 8) % preset.fileProfiles.length],
  };
}

function inferActionSubject(lower: string, lineIndex: number): LyricSubject | null {
  if (/\b(run|running|escape|chase|leave|leaving|gone|lock|unlock)\b/.test(lower)) {
    return lineIndex % 2 === 0 ? 'car-highway' : 'key-lock';
  }
  if (/\b(miss|missing|remember|forget|memory|sorry|goodbye|write|read)\b/.test(lower)) {
    return lineIndex % 2 === 0 ? 'paper-letter' : 'ghost-shadow';
  }
  if (/\b(rise|climb|above|high|higher|top|fall|falling|drop)\b/.test(lower)) {
    return lineIndex % 2 === 0 ? 'mountain-peak' : 'wings-flight';
  }
  if (/\b(want|need|feel|touch|hold|close|mine|yours|together)\b/.test(lower)) {
    return lineIndex % 2 === 0 ? 'heart-passion' : 'hand-hold';
  }
  if (/\b(dance|jump|jumpin|bounce|groove|vibe|move)\b/.test(lower)) {
    return 'drink-party';
  }
  if (/\b(see|look|watch|stare|mirror|show)\b/.test(lower)) {
    return 'eye-gaze';
  }
  if (/\b(find|search|lost|where|way|around)\b/.test(lower)) {
    return 'compass-search';
  }
  return null;
}

export function analyzeLineSemantics(
  line: TimedLine | null,
  track: TrackMetadata | null,
  identity: SongLyricIdentity
): LineSemantics {
  if (!line || line.words.length === 0) {
    const fallbackSubj = identity.songTopSubjects[0] ?? 'aurora-vibe';
    const meta = SUBJECT_BY_ID[fallbackSubj];
    return {
      subject: fallbackSubj,
      subjectLabel: meta.label,
      ambientEffect: meta.ambient || identity.ambientEffect,
      motif: meta.motif,
      heroWord: track?.title || 'Live',
      heroWordIndex: 0,
      gpsTarget: track?.artist || 'Your person',
      fileName: `${(track?.title || 'session').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'track'}${meta.ext}`,
      actionBadge: meta.badge,
      intensity: 0.9,
    };
  }

  const lower = line.text.toLowerCase();
  const direct = matchConcreteSubject(lower);
  const inferred = direct ?? inferActionSubject(lower, line.lineIndex);
  const subject: LyricSubject =
    inferred ?? identity.songTopSubjects[line.lineIndex % identity.songTopSubjects.length] ?? 'aurora-vibe';
  const meta = SUBJECT_BY_ID[subject] ?? SUBJECT_BY_ID['aurora-vibe'];

  // Choose highest-signal non-stopword
  let heroWordIndex = 0;
  let bestWordScore = -1;
  for (let i = 0; i < line.words.length; i++) {
    const raw = line.words[i];
    const clean = raw.toLowerCase().replace(/[^a-z0-9']/g, '');
    if (!clean) continue;
    let score = clean.length;
    if (STOPWORDS.has(clean)) score -= 8;
    if (SUBJECT_RULES.some((r) => r.regex.test(clean))) score += 10;
    if (score > bestWordScore) {
      bestWordScore = score;
      heroWordIndex = i;
    }
  }

  const heroRaw = line.words[heroWordIndex] || line.words[0];
  const heroWord = heroRaw.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9']+$/g, '') || heroRaw;
  const cleanFileStem = heroWord.toLowerCase().replace(/[^a-z0-9]/g, '') || 'moment';

  let gpsTarget = track?.artist || 'Your person';
  if (/\b(you|your|baby|love|pyaar|jaan)\b/.test(lower)) gpsTarget = 'Your person';
  else if (/\b(home|house|back)\b/.test(lower)) gpsTarget = 'Home';
  else if (/\b(moon|stars|sky|chaand)\b/.test(lower)) gpsTarget = 'The stars';
  else if (/\b(city|street|club|midnight|night)\b/.test(lower)) gpsTarget = identity.mapRegion.city;
  else if (/\b(world|earth|horizon)\b/.test(lower)) gpsTarget = identity.mapRegion.landmark;

  let intensity = 0.88;
  if (/[!?]/.test(line.text) || meta.motif === 'fire-flame' || meta.motif === 'money-action') intensity = 1.24;
  else if (meta.motif === 'heart-love' || meta.motif === 'globe-world') intensity = 1.08;
  else if (meta.motif === 'rain-storm') intensity = 0.74;

  return {
    subject,
    subjectLabel: meta.label,
    ambientEffect: direct ? meta.ambient : identity.ambientEffect,
    motif: meta.motif,
    heroWord,
    heroWordIndex,
    gpsTarget,
    fileName: `${cleanFileStem}${meta.ext}`,
    actionBadge: meta.badge,
    intensity,
  };
}

const DRUM_NEIGHBORS: Record<string, [string, string]> = {
  never: ['maybe', 'always'],
  always: ['never', 'forever'],
  leave: ['stay', 'both'],
  stay: ['leave', 'wait'],
  love: ['miss', 'hate'],
  hate: ['fear', 'love'],
  dark: ['dim', 'bright'],
  darkness: ['shadow', 'light'],
  light: ['shadow', 'glow'],
  night: ['dusk', 'day'],
  day: ['night', 'dawn'],
  fire: ['spark', 'ice'],
  ice: ['cold', 'fire'],
  alone: ['apart', 'together'],
  together: ['close', 'alone'],
  forever: ['today', 'never'],
  tonight: ['yesterday', 'tomorrow'],
  high: ['rise', 'low'],
  low: ['deep', 'high'],
  fall: ['drop', 'fly'],
  fly: ['soar', 'fall'],
  fast: ['rush', 'slow'],
  slow: ['drift', 'fast'],
  mine: ['yours', 'ours'],
  yours: ['mine', 'theirs'],
  both: ['one', 'all'],
  we: ['you', 'us'],
  you: ['me', 'we'],
  me: ['you', 'us'],
  real: ['true', 'dream'],
  dream: ['wake', 'real'],
  rain: ['mist', 'sun'],
  sun: ['moon', 'rain'],
  broken: ['torn', 'whole'],
  whole: ['full', 'broken'],
  safe: ['lost', 'free'],
  free: ['wild', 'held'],
  alive: ['awake', 'numb'],
  awake: ['dream', 'asleep'],
  eyes: ['mind', 'soul'],
  heart: ['soul', 'mind'],
  world: ['earth', 'sky'],
  sky: ['earth', 'stars'],
  home: ['away', 'here'],
  here: ['there', 'now'],
  there: ['here', 'far'],
  now: ['then', 'next'],
  end: ['start', 'now'],
  start: ['begin', 'end'],
  right: ['left', 'close'],
  wrong: ['right', 'lost'],
  cold: ['chill', 'warm'],
  warm: ['soft', 'cold'],
  sweet: ['bitter', 'soft'],
  wild: ['calm', 'free'],
  calm: ['still', 'wild'],
  loud: ['echo', 'quiet'],
  quiet: ['still', 'loud'],
  fade: ['glow', 'shine'],
  shine: ['spark', 'fade'],
  burn: ['glow', 'freeze'],
  cry: ['sigh', 'smile'],
  smile: ['laugh', 'cry'],
  tears: ['rain', 'joy'],
  pain: ['ache', 'peace'],
  peace: ['calm', 'storm'],
  storm: ['thunder', 'calm'],
  wait: ['pause', 'go'],
  go: ['stay', 'run'],
  run: ['walk', 'fly'],
  hide: ['seek', 'show'],
  truth: ['fact', 'lie'],
  lie: ['secret', 'truth'],
  lost: ['gone', 'found'],
  found: ['near', 'lost'],
  time: ['hour', 'moment'],
  pyaar: ['ishq', 'dard'],
  dil: ['jaan', 'naina'],
  raat: ['shaam', 'subah'],
  dard: ['gham', 'sukoon'],
  khwab: ['nazar', 'haqeeqat'],
};

export function getDrumWheelNeighbors(
  word: string,
  prevWords: string[],
  nextWords: string[],
  seed: number
): [string, string] {
  const clean = word.toLowerCase().replace(/[^a-z0-9']/g, '');
  const mapped = DRUM_NEIGHBORS[clean];
  if (mapped) return mapped;

  const topCandidate = prevWords[seed % Math.max(1, prevWords.length)] || 'always';
  const botCandidate = nextWords[(seed + 1) % Math.max(1, nextWords.length)] || 'forever';
  return [
    topCandidate.toLowerCase() === clean ? 'always' : topCandidate,
    botCandidate.toLowerCase() === clean ? 'forever' : botCandidate,
  ];
}

function pickNonRepeating<T>(
  candidates: readonly T[],
  prev: T | null,
  lineIdx: number,
  seed: number
): T {
  const rotated = candidates[(lineIdx + seed) % candidates.length];
  if (rotated !== prev) return rotated;
  for (const c of candidates) {
    if (c !== prev) return c;
  }
  return candidates[0];
}

export function buildNeonArchetypeSequence(
  lines: TimedLine[],
  track: TrackMetadata | null,
  identity: SongLyricIdentity
): NeonCardArchetype[] {
  const result: NeonCardArchetype[] = [];
  let prev: NeonCardArchetype | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const sem = analyzeLineSemantics(line, track, identity);
    let pool: readonly NeonCardArchetype[];

    if (sem.motif === 'money-action') {
      pool = ['confirm-sheet', 'transit-pass', 'mesh-card'];
    } else if (sem.motif === 'road-location') {
      pool = ['transit-pass', 'imessage-stack', 'mesh-card'];
    } else if (sem.motif === 'heart-love') {
      pool = ['heart-pill', 'mesh-card', 'imessage-stack'];
    } else if (sem.motif === 'message-voice' || line.words.length <= 4) {
      pool = ['imessage-stack', 'confirm-sheet', 'heart-pill'];
    } else {
      pool = ['mesh-card', 'transit-pass', 'heart-pill', 'imessage-stack', 'confirm-sheet'];
    }

    const chosen: NeonCardArchetype = pickNonRepeating(pool, prev, i, identity.seed);
    result.push(chosen);
    prev = chosen;
  }

  return result;
}

export function buildEditorialSceneSequence(
  lines: TimedLine[],
  track: TrackMetadata | null,
  identity: SongLyricIdentity
): EditorialScene[] {
  const result: EditorialScene[] = [];
  let prev: EditorialScene | null = null;

  for (let i = 0; i < lines.length; i++) {
    const sem = analyzeLineSemantics(lines[i], track, identity);
    let pool: readonly EditorialScene[];

    switch (sem.motif) {
      case 'time-schedule':
        pool = ['calendar-popup', 'daily-drop', 'desktop-browser'];
        break;
      case 'globe-world':
        pool = ['desktop-browser', 'daily-drop', 'dark-search'];
        break;
      case 'social-people':
        pool = ['notes-row', 'desktop-browser', 'daily-drop'];
        break;
      case 'fire-flame':
      case 'money-action':
        pool = ['daily-drop', 'dark-search', 'vector-map'];
        break;
      case 'moon-eclipse':
      case 'rain-storm':
        pool = ['dark-search', 'desktop-browser', 'notes-row'];
        break;
      case 'road-location':
        pool = ['vector-map', 'daily-drop', 'dark-search'];
        break;
      default:
        pool = ['desktop-browser', 'daily-drop', 'calendar-popup', 'notes-row', 'dark-search', 'vector-map'];
        break;
    }

    const chosen: EditorialScene = pickNonRepeating(pool, prev, i, identity.seed);
    result.push(chosen);
    prev = chosen;
  }

  return result;
}

export function buildStudioSceneSequence(
  lines: TimedLine[],
  track: TrackMetadata | null,
  identity: SongLyricIdentity
): StudioScene[] {
  const result: StudioScene[] = [];
  let prev: StudioScene | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const sem = analyzeLineSemantics(line, track, identity);
    const hasContrastModal = /\b(never|always|would|could|leave|stay|both|either|maybe)\b/i.test(line.text);
    let pool: readonly StudioScene[];

    if (hasContrastModal) {
      pool = ['drum-picker', 'figma-box', 'imessage-composer'];
    } else if (sem.motif === 'road-location') {
      pool = ['gps-nav', 'figma-box', 'freeform-canvas'];
    } else if (sem.motif === 'heart-love' || sem.motif === 'social-people') {
      pool = ['camera-wall', 'imessage-composer', 'freeform-canvas'];
    } else if (sem.motif === 'message-voice') {
      pool = ['imessage-composer', 'figma-box', 'drum-picker'];
    } else if (sem.motif === 'moon-eclipse' || sem.motif === 'rain-storm' || sem.motif === 'globe-world') {
      pool = ['freeform-canvas', 'camera-wall', 'gps-nav'];
    } else {
      pool = ['figma-box', 'freeform-canvas', 'drum-picker', 'camera-wall', 'imessage-composer', 'gps-nav'];
    }

    const chosen: StudioScene = pickNonRepeating(pool, prev, i, identity.seed);
    result.push(chosen);
    prev = chosen;
  }

  return result;
}

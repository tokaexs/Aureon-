import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scope: string;
}

export interface StoredSettings {
  themePreset:
    | 'auto'
    | 'dynamic'
    | 'red-black'
    | 'party-prism'
    | 'crimson-noir'
    | 'watercolor-classic'
    | 'midnight-violet'
    | 'deep-obsidian'
    | 'aurora-blue';
  defaultVisualizer:
    | 'ambient'
    | 'party'
    | 'lyrics'
    | 'universe'
    | 'star'
    | 'particle-dissolve'
    | 'watercolor'
    | 'scrapbook'
    | 'kinetic-flow'
    | 'neon-cards'
    | 'desktop-editorial'
    | 'studio-ui'
    | 'code-ide'
    | 'orbit-kinetic'
    | 'dj'
    | 'plasma-wave'
    | 'doom'
    | 'lyric-cover'
    | 'periodic-table'
    | 'nucleosynthesis'
    | 'hogwarts';
  animationIntensity: number;
  performanceMode: 'high' | 'balanced' | 'low';
  reducedMotion: boolean;
  autoHideHudInFullscreen: boolean;
  hideControlsInFullscreen: boolean;
  spanAllMonitors: boolean;
  metadataReactivity: 'dynamic' | 'calm';
  spotifyClientId: string;
  autoManageSpotify: boolean;
  lyricsProviderUrl: string;
  enableLicensedLyrics: boolean;
  ambientLineVisibility: 'fullscreen' | 'always' | 'off';
  ambientLineStyle: 'mist' | 'led' | 'hybrid';
  ambientLineThickness: number;
  ambientLineIntensity: number;
  ambientLineGlow: number;
  ambientLineFlow: boolean;
  ambientLineColorMode: 'song' | 'theme' | 'white';
  ambientLineFlowSpeed: number;
  ambientLineBeatSync: boolean;
  showStartupAnimation: boolean;
}

export const DEFAULT_SETTINGS: StoredSettings = {
  themePreset: 'auto',
  defaultVisualizer: 'universe',
  animationIntensity: 1.0,
  performanceMode: 'high',
  reducedMotion: false,
  autoHideHudInFullscreen: true,
  hideControlsInFullscreen: true,
  spanAllMonitors: false,
  metadataReactivity: 'dynamic',
  spotifyClientId: '',
  autoManageSpotify: true,
  lyricsProviderUrl: 'https://lrclib.net/api/get',
  enableLicensedLyrics: true,
  ambientLineVisibility: 'fullscreen',
  ambientLineStyle: 'hybrid',
  ambientLineThickness: 3,
  ambientLineIntensity: 1.0,
  ambientLineGlow: 0.8,
  ambientLineFlow: true,
  ambientLineColorMode: 'song',
  ambientLineFlowSpeed: 1.0,
  ambientLineBeatSync: true,
  showStartupAnimation: true,
};

let cachedSettings: StoredSettings | null = null;
let cachedTokens: StoredTokens | null | undefined = undefined;
let ensuredDataDir: string | null = null;

function getDataDir(): string {
  if (ensuredDataDir) return ensuredDataDir;
  const dir = path.join(app.getPath('userData'), 'cleflyric-data');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  ensuredDataDir = dir;
  return dir;
}

export function loadSettings(): StoredSettings {
  if (cachedSettings) {
    return { ...cachedSettings };
  }
  try {
    const file = path.join(getDataDir(), 'settings.json');
    if (!fs.existsSync(file)) {
      cachedSettings = { ...DEFAULT_SETTINGS };
      return { ...cachedSettings };
    }
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<Omit<StoredSettings, 'defaultVisualizer'>> & {
      defaultVisualizer?: string;
    };
    const normalizedDefault =
      parsed.defaultVisualizer === 'crt-code'
        ? 'code-ide'
        : parsed.defaultVisualizer;
    cachedSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      defaultVisualizer:
        (normalizedDefault as StoredSettings['defaultVisualizer']) ??
        DEFAULT_SETTINGS.defaultVisualizer,
    };
    return { ...cachedSettings };
  } catch {
    cachedSettings = { ...DEFAULT_SETTINGS };
    return { ...cachedSettings };
  }
}

export function saveSettings(partial: Partial<StoredSettings>): StoredSettings {
  const current = loadSettings();
  const next: StoredSettings = {
    ...current,
    ...partial,
    animationIntensity: Math.min(1.5, Math.max(0.25, partial.animationIntensity ?? current.animationIntensity)),
    ambientLineThickness: Math.min(
      24,
      Math.max(
        1,
        Math.round((partial.ambientLineThickness ?? current.ambientLineThickness) * 2) / 2
      )
    ),
    ambientLineIntensity: Math.min(
      1.5,
      Math.max(0.25, partial.ambientLineIntensity ?? current.ambientLineIntensity)
    ),
    ambientLineGlow: Math.min(1.5, Math.max(0, partial.ambientLineGlow ?? current.ambientLineGlow)),
    ambientLineColorMode:
      partial.ambientLineColorMode === 'song' ||
      partial.ambientLineColorMode === 'theme' ||
      partial.ambientLineColorMode === 'white'
        ? partial.ambientLineColorMode
        : current.ambientLineColorMode,
    ambientLineFlowSpeed: Math.min(
      2.5,
      Math.max(
        0.2,
        Math.round((partial.ambientLineFlowSpeed ?? current.ambientLineFlowSpeed) * 10) / 10
      )
    ),
    ambientLineBeatSync:
      typeof partial.ambientLineBeatSync === 'boolean'
        ? partial.ambientLineBeatSync
        : current.ambientLineBeatSync,
    showStartupAnimation:
      typeof partial.showStartupAnimation === 'boolean'
        ? partial.showStartupAnimation
        : current.showStartupAnimation,
  };
  cachedSettings = next;
  const file = path.join(getDataDir(), 'settings.json');
  void fs.promises.writeFile(file, JSON.stringify(next, null, 2), 'utf-8').catch(() => {
    // Ignore transient disk write errors
  });
  return { ...next };
}

export function saveTokens(tokens: StoredTokens): void {
  cachedTokens = { ...tokens };
  const file = path.join(getDataDir(), 'spotify-tokens.bin');
  const payload = JSON.stringify(tokens);
  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(payload);
    fs.writeFileSync(file, encrypted);
  } else {
    // Fallback only if OS keyring/DPAPI is unavailable
    fs.writeFileSync(file, Buffer.from(payload, 'utf-8'));
  }
}

export function loadTokens(): StoredTokens | null {
  if (cachedTokens !== undefined) {
    return cachedTokens ? { ...cachedTokens } : null;
  }
  try {
    const file = path.join(getDataDir(), 'spotify-tokens.bin');
    if (!fs.existsSync(file)) {
      cachedTokens = null;
      return null;
    }
    const raw = fs.readFileSync(file);
    let jsonStr: string;
    if (safeStorage.isEncryptionAvailable()) {
      jsonStr = safeStorage.decryptString(raw);
    } else {
      jsonStr = raw.toString('utf-8');
    }
    cachedTokens = JSON.parse(jsonStr) as StoredTokens;
    return { ...cachedTokens };
  } catch {
    cachedTokens = null;
    return null;
  }
}

export function clearTokens(): void {
  cachedTokens = null;
  const file = path.join(getDataDir(), 'spotify-tokens.bin');
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
  }
}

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
  themePreset: 'dynamic' | 'crimson-noir' | 'midnight-violet' | 'deep-obsidian' | 'aurora-blue';
  defaultVisualizer: 'ambient' | 'party' | 'lyrics' | 'universe' | 'star';
  animationIntensity: number;
  performanceMode: 'high' | 'balanced' | 'low';
  reducedMotion: boolean;
  autoHideHudInFullscreen: boolean;
  hideControlsInFullscreen: boolean;
  metadataReactivity: 'dynamic' | 'calm';
  spotifyClientId: string;
  lyricsProviderUrl: string;
  enableLicensedLyrics: boolean;
}

export const DEFAULT_SETTINGS: StoredSettings = {
  themePreset: 'crimson-noir',
  defaultVisualizer: 'universe',
  animationIntensity: 1.0,
  performanceMode: 'high',
  reducedMotion: false,
  autoHideHudInFullscreen: true,
  hideControlsInFullscreen: true,
  metadataReactivity: 'dynamic',
  spotifyClientId: '',
  lyricsProviderUrl: 'https://lrclib.net/api/get',
  enableLicensedLyrics: true,
};

function getDataDir(): string {
  const dir = path.join(app.getPath('userData'), 'sonora-data');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function loadSettings(): StoredSettings {
  try {
    const file = path.join(getDataDir(), 'settings.json');
    if (!fs.existsSync(file)) {
      return { ...DEFAULT_SETTINGS };
    }
    const raw = fs.readFileSync(file, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoredSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(partial: Partial<StoredSettings>): StoredSettings {
  const current = loadSettings();
  const next: StoredSettings = {
    ...current,
    ...partial,
    animationIntensity: Math.min(1.5, Math.max(0.25, partial.animationIntensity ?? current.animationIntensity)),
  };
  const file = path.join(getDataDir(), 'settings.json');
  fs.writeFileSync(file, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

export function saveTokens(tokens: StoredTokens): void {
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
  try {
    const file = path.join(getDataDir(), 'spotify-tokens.bin');
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file);
    let jsonStr: string;
    if (safeStorage.isEncryptionAvailable()) {
      jsonStr = safeStorage.decryptString(raw);
    } else {
      jsonStr = raw.toString('utf-8');
    }
    return JSON.parse(jsonStr) as StoredTokens;
  } catch {
    return null;
  }
}

export function clearTokens(): void {
  const file = path.join(getDataDir(), 'spotify-tokens.bin');
  if (fs.existsSync(file)) {
    fs.unlinkSync(file);
  }
}

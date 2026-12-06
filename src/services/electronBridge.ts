import { SonoraElectronAPI } from '@/types/sonora';

declare global {
  interface Window {
    sonora?: SonoraElectronAPI;
  }
}

export function getElectronAPI(): SonoraElectronAPI | null {
  if (typeof window !== 'undefined' && window.sonora) {
    return window.sonora;
  }
  return null;
}

export const DEFAULT_CLIENT_SETTINGS = {
  themePreset: 'crimson-noir' as const,
  defaultVisualizer: 'universe' as const,
  animationIntensity: 1.0,
  performanceMode: 'high' as const,
  reducedMotion: false,
  autoHideHudInFullscreen: true,
  hideControlsInFullscreen: true,
  spanAllMonitors: false,
  metadataReactivity: 'dynamic' as const,
  spotifyClientId: '',
  lyricsProviderUrl: 'https://lrclib.net/api/get',
  enableLicensedLyrics: true,
};

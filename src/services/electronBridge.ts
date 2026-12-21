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
  themePreset: 'auto' as const,
  defaultVisualizer: 'universe' as const,
  animationIntensity: 1.0,
  performanceMode: 'high' as const,
  reducedMotion: false,
  autoHideHudInFullscreen: true,
  hideControlsInFullscreen: true,
  spanAllMonitors: false,
  metadataReactivity: 'dynamic' as const,
  spotifyClientId: '',
  autoManageSpotify: true,
  lyricsProviderUrl: 'https://lrclib.net/api/get',
  enableLicensedLyrics: true,
  ambientLineVisibility: 'fullscreen' as const,
  ambientLineStyle: 'hybrid' as const,
  ambientLineThickness: 3,
  ambientLineIntensity: 1.0,
  ambientLineGlow: 0.8,
  ambientLineFlow: true,
  ambientLineColorMode: 'song' as const,
  ambientLineFlowSpeed: 1.0,
  ambientLineBeatSync: true,
};

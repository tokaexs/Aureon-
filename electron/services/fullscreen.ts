import { app, BrowserWindow, Rectangle, screen } from 'electron';
import { loadSettings } from './store';

let isSpanningMonitors = false;
let savedNormalBounds: Rectangle | null = null;
let savedWasMaximized = false;

export function getDisplayCount(): number {
  try {
    return screen.getAllDisplays().length;
  } catch {
    return 1;
  }
}

export function isWindowFullscreenOrSpanning(win: BrowserWindow | null): boolean {
  return Boolean(win?.isFullScreen() || isSpanningMonitors);
}

export function getWindowState(win: BrowserWindow | null) {
  let primaryDisplayInset: { left: number; top: number; right: number; bottom: number } | undefined;
  if (isSpanningMonitors) {
    const combined = getCombinedDisplayBounds();
    if (combined) {
      const primary = screen.getPrimaryDisplay().bounds;
      primaryDisplayInset = {
        left: Math.max(0, primary.x - combined.x),
        top: Math.max(0, primary.y - combined.y),
        right: Math.max(0, combined.x + combined.width - (primary.x + primary.width)),
        bottom: Math.max(0, combined.y + combined.height - (primary.y + primary.height)),
      };
    }
  }
  return {
    isMaximized: win?.isMaximized() ?? false,
    isFullScreen: isWindowFullscreenOrSpanning(win),
    isSpanningMonitors,
    displayCount: getDisplayCount(),
    primaryDisplayInset,
    platform: process.platform,
    appVersion: app.getVersion(),
  };
}

export function emitWindowStateTo(win: BrowserWindow | null): void {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('window:state-changed', getWindowState(win));
}

function getCombinedDisplayBounds(): Rectangle | null {
  const displays = screen.getAllDisplays();
  if (displays.length <= 1) return null;
  const minX = Math.min(...displays.map((d) => d.bounds.x));
  const minY = Math.min(...displays.map((d) => d.bounds.y));
  const maxX = Math.max(...displays.map((d) => d.bounds.x + d.bounds.width));
  const maxY = Math.max(...displays.map((d) => d.bounds.y + d.bounds.height));
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function setAppFullscreen(win: BrowserWindow | null, flag: boolean): boolean {
  if (!win || win.isDestroyed()) return false;

  const settings = loadSettings();
  const combined = getCombinedDisplayBounds();

  if (flag) {
    if (settings.spanAllMonitors && combined) {
      if (!isSpanningMonitors) {
        savedWasMaximized = win.isMaximized();
        savedNormalBounds = win.getNormalBounds();
      }

      const applySpan = () => {
        if (win.isDestroyed()) return;
        if (win.isMaximized()) {
          win.unmaximize();
        }
        isSpanningMonitors = true;
        win.setAlwaysOnTop(true, 'screen-saver');
        win.setBounds(combined, false);
        // Re-apply after Windows DWM finishes unmaximize/leave-fullscreen transition
        setTimeout(() => {
          if (!win.isDestroyed() && isSpanningMonitors) {
            win.setBounds(combined, false);
            emitWindowStateTo(win);
          }
        }, 60);
        emitWindowStateTo(win);
      };

      if (win.isFullScreen()) {
        let done = false;
        const onceDone = () => {
          if (done) return;
          done = true;
          applySpan();
        };
        win.once('leave-full-screen', onceDone);
        win.setFullScreen(false);
        setTimeout(onceDone, 160);
      } else {
        applySpan();
      }
      return true;
    }

    isSpanningMonitors = false;
    win.setAlwaysOnTop(false);
    win.setFullScreen(true);
    setTimeout(() => emitWindowStateTo(win), 80);
    return true;
  }

  if (isSpanningMonitors) {
    isSpanningMonitors = false;
    win.setAlwaysOnTop(false);
    if (savedNormalBounds) {
      win.setBounds(savedNormalBounds, false);
      savedNormalBounds = null;
    }
    if (savedWasMaximized) {
      savedWasMaximized = false;
      win.maximize();
    }
    emitWindowStateTo(win);
    return false;
  }

  win.setAlwaysOnTop(false);
  win.setFullScreen(false);
  return false;
}

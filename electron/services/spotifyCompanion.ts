import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BrowserWindow, shell } from 'electron';
import { loadSettings } from './store';

let launchInFlight: Promise<boolean> | null = null;
let hasClosedOnExit = false;

export function resolveWindowsSpotifyExecutable(): string | null {
  const candidates = [
    path.join(process.env.APPDATA || '', 'Spotify', 'Spotify.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Spotify', 'Spotify.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'Spotify.exe'),
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      // Use accessSync rather than existsSync/statSync because WindowsApps app-execution aliases return EACCES on stat()
      fs.accessSync(candidate, fs.constants.F_OK);
      return candidate;
    } catch {
      // Ignore missing or inaccessible path candidates
    }
  }
  return null;
}

export function isSpotifyRunning(): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      if (process.platform === 'win32') {
        execFile(
          'tasklist',
          ['/FI', 'IMAGENAME eq Spotify.exe', '/NH'],
          { windowsHide: true, timeout: 2500 },
          (err, stdout) => {
            if (err) {
              resolve(false);
              return;
            }
            resolve((stdout || '').toLowerCase().includes('spotify.exe'));
          }
        );
        return;
      }

      const target = process.platform === 'darwin' ? 'Spotify' : 'spotify';
      execFile('pgrep', ['-x', target], { timeout: 2000 }, (err) => {
        resolve(!err);
      });
    } catch {
      resolve(false);
    }
  });
}

function minimizeSpotifyWindowBackground(getMainWindow?: () => BrowserWindow | null): void {
  if (process.platform !== 'win32') return;

  const psScript = [
    'Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class Win32Min {',
    '  [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);',
    '}',
    '"@',
    'for ($i = 0; $i -lt 20; $i++) {',
    '  $procs = Get-Process -Name Spotify -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }',
    '  if ($procs) {',
    '    foreach ($p in $procs) { [void][Win32Min]::ShowWindowAsync($p.MainWindowHandle, 6) }',
    '    break',
    '  }',
    '  Start-Sleep -Milliseconds 350',
    '}',
  ].join('\n');

  try {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-WindowStyle', 'Hidden', '-NonInteractive', '-Command', psScript],
      {
        stdio: 'ignore',
        windowsHide: true,
        detached: false,
      }
    );

    const restoreMainFocus = () => {
      try {
        const win = getMainWindow?.();
        if (win && !win.isDestroyed()) {
          win.show();
          win.focus();
        }
      } catch {
        // Ignore window lifecycle races during shutdown
      }
    };

    child.once('error', () => {
      restoreMainFocus();
    });
    child.once('exit', () => {
      restoreMainFocus();
    });
  } catch {
    // Best-effort minimize only
  }
}

export function launchSpotifyInBackground(
  getMainWindow?: () => BrowserWindow | null,
  options?: { force?: boolean }
): Promise<boolean> {
  if (!options?.force && !loadSettings().autoManageSpotify) {
    return Promise.resolve(false);
  }

  if (launchInFlight) {
    return launchInFlight;
  }

  launchInFlight = (async () => {
    try {
      const running = await isSpotifyRunning();
      if (running) {
        return true;
      }

      if (process.platform === 'win32') {
        const exePath = resolveWindowsSpotifyExecutable();
        if (exePath) {
          const child = spawn(exePath, ['--minimized'], {
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
          });
          child.on('error', () => {
            // Avoid unhandled error events when Spotify cannot start
          });
          child.unref();
          minimizeSpotifyWindowBackground(getMainWindow);
          return true;
        }

        await shell.openExternal('spotify:').catch(() => {});
        minimizeSpotifyWindowBackground(getMainWindow);
        return true;
      }

      if (process.platform === 'darwin') {
        const child = spawn('open', ['-g', '-j', '-a', 'Spotify'], {
          detached: true,
          stdio: 'ignore',
        });
        child.on('error', () => {});
        child.unref();
        return true;
      }

      const child = spawn('spotify', ['--minimized'], {
        detached: true,
        stdio: 'ignore',
      });
      child.on('error', () => {});
      child.unref();
      return true;
    } catch {
      return false;
    }
  })().finally(() => {
    launchInFlight = null;
  });

  return launchInFlight;
}

export function closeSpotifyOnAppExit(): void {
  if (hasClosedOnExit) return;
  hasClosedOnExit = true;

  if (!loadSettings().autoManageSpotify) {
    return;
  }

  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/IM', 'Spotify.exe', '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
        timeout: 2500,
      });
    } else if (process.platform === 'darwin') {
      execFileSync('osascript', ['-e', 'tell application "Spotify" to quit'], {
        stdio: 'ignore',
        timeout: 2500,
      });
    } else {
      execFileSync('pkill', ['-x', 'spotify'], {
        stdio: 'ignore',
        timeout: 2500,
      });
    }
  } catch {
    // Spotify may already be closed or unavailable
  }
}

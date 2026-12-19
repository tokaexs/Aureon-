"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveWindowsSpotifyExecutable = resolveWindowsSpotifyExecutable;
exports.isSpotifyRunning = isSpotifyRunning;
exports.launchSpotifyInBackground = launchSpotifyInBackground;
exports.closeSpotifyOnAppExit = closeSpotifyOnAppExit;
const node_child_process_1 = require("node:child_process");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const store_1 = require("./store");
let launchInFlight = null;
let hasClosedOnExit = false;
function resolveWindowsSpotifyExecutable() {
    const candidates = [
        node_path_1.default.join(process.env.APPDATA || '', 'Spotify', 'Spotify.exe'),
        node_path_1.default.join(process.env.LOCALAPPDATA || '', 'Spotify', 'Spotify.exe'),
        node_path_1.default.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'Spotify.exe'),
    ];
    for (const candidate of candidates) {
        if (!candidate)
            continue;
        try {
            // Use accessSync rather than existsSync/statSync because WindowsApps app-execution aliases return EACCES on stat()
            node_fs_1.default.accessSync(candidate, node_fs_1.default.constants.F_OK);
            return candidate;
        }
        catch {
            // Ignore missing or inaccessible path candidates
        }
    }
    return null;
}
function isSpotifyRunning() {
    return new Promise((resolve) => {
        try {
            if (process.platform === 'win32') {
                (0, node_child_process_1.execFile)('tasklist', ['/FI', 'IMAGENAME eq Spotify.exe', '/NH'], { windowsHide: true, timeout: 2500 }, (err, stdout) => {
                    if (err) {
                        resolve(false);
                        return;
                    }
                    resolve((stdout || '').toLowerCase().includes('spotify.exe'));
                });
                return;
            }
            const target = process.platform === 'darwin' ? 'Spotify' : 'spotify';
            (0, node_child_process_1.execFile)('pgrep', ['-x', target], { timeout: 2000 }, (err) => {
                resolve(!err);
            });
        }
        catch {
            resolve(false);
        }
    });
}
function minimizeSpotifyWindowBackground(getMainWindow) {
    if (process.platform !== 'win32')
        return;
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
        const child = (0, node_child_process_1.spawn)('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-NonInteractive', '-Command', psScript], {
            stdio: 'ignore',
            windowsHide: true,
            detached: false,
        });
        const restoreMainFocus = () => {
            try {
                const win = getMainWindow?.();
                if (win && !win.isDestroyed()) {
                    win.show();
                    win.focus();
                }
            }
            catch {
                // Ignore window lifecycle races during shutdown
            }
        };
        child.once('error', () => {
            restoreMainFocus();
        });
        child.once('exit', () => {
            restoreMainFocus();
        });
    }
    catch {
        // Best-effort minimize only
    }
}
function launchSpotifyInBackground(getMainWindow, options) {
    if (!options?.force && !(0, store_1.loadSettings)().autoManageSpotify) {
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
                    const child = (0, node_child_process_1.spawn)(exePath, ['--minimized'], {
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
                await electron_1.shell.openExternal('spotify:').catch(() => { });
                minimizeSpotifyWindowBackground(getMainWindow);
                return true;
            }
            if (process.platform === 'darwin') {
                const child = (0, node_child_process_1.spawn)('open', ['-g', '-j', '-a', 'Spotify'], {
                    detached: true,
                    stdio: 'ignore',
                });
                child.on('error', () => { });
                child.unref();
                return true;
            }
            const child = (0, node_child_process_1.spawn)('spotify', ['--minimized'], {
                detached: true,
                stdio: 'ignore',
            });
            child.on('error', () => { });
            child.unref();
            return true;
        }
        catch {
            return false;
        }
    })().finally(() => {
        launchInFlight = null;
    });
    return launchInFlight;
}
function closeSpotifyOnAppExit() {
    if (hasClosedOnExit)
        return;
    hasClosedOnExit = true;
    if (!(0, store_1.loadSettings)().autoManageSpotify) {
        return;
    }
    try {
        if (process.platform === 'win32') {
            (0, node_child_process_1.execFileSync)('taskkill', ['/IM', 'Spotify.exe', '/T', '/F'], {
                windowsHide: true,
                stdio: 'ignore',
                timeout: 2500,
            });
        }
        else if (process.platform === 'darwin') {
            (0, node_child_process_1.execFileSync)('osascript', ['-e', 'tell application "Spotify" to quit'], {
                stdio: 'ignore',
                timeout: 2500,
            });
        }
        else {
            (0, node_child_process_1.execFileSync)('pkill', ['-x', 'spotify'], {
                stdio: 'ignore',
                timeout: 2500,
            });
        }
    }
    catch {
        // Spotify may already be closed or unavailable
    }
}

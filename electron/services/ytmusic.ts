import { ChildProcessWithoutNullStreams, execFile, spawn } from 'node:child_process';
import { shell } from 'electron';

export interface YtMusicConnectionStatus {
  connected: boolean;
  isOpen: boolean;
  signedIn: boolean;
  accountName: string | null;
  avatarUrl: string | null;
  error: string | null;
}

export interface YtTrackMetadata {
  id: string;
  uri: string;
  title: string;
  artist: string;
  artists: string[];
  album: string;
  albumArtUrl: string;
  durationMs: number;
  explicit: boolean;
  externalUrl?: string;
}

export interface YtPlaybackState {
  isPlaying: boolean;
  progressMs: number;
  timestamp: number;
  track: YtTrackMetadata | null;
  device: {
    id: string | null;
    name: string;
    type: string;
    isActive: boolean;
    volumePercent: number | null;
  } | null;
  hasActiveDevice: boolean;
  isDemoMode: boolean;
  shuffleState?: boolean;
  repeatState?: 'off' | 'track' | 'context';
  error?: string | null;
}

export interface YtRecentlyPlayedItem {
  id: string;
  playedAt: string;
  track: YtTrackMetadata;
}

const YT_MUSIC_URL = 'https://music.youtube.com';

let isConnected = false;
let lastError: string | null = null;
let recentTracks: YtRecentlyPlayedItem[] = [];
let lastRecordedTrackId: string | null = null;
let lastSourceApp: string | null = null;

let psProcess: ChildProcessWithoutNullStreams | null = null;
let psStdoutBuffer = '';
let pendingQueue: Array<{
  resolve: (line: string) => void;
  reject: (err: Error) => void;
}> = [];

const SMTC_WORKER_SCRIPT = `
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
Function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}
$asTaskNoResult = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
$mgr = Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])

$lastThumbKey = ''
$lastThumbDataUrl = ''

function Pick-Session {
  $sessions = $mgr.GetSessions()
  if (-not $sessions -or $sessions.Count -eq 0) { return $null }

  $preferred = $null
  foreach ($s in $sessions) {
    $id = ($s.SourceAppUserModelId + '').ToLowerInvariant()
    $isBrowserOrYt = $id -match 'chrome|msedge|brave|firefox|opera|vivaldi|arc|youtube|music\.youtube'
    $isSpotify = $id -match 'spotify'
    $info = $s.GetPlaybackInfo()
    $playing = ($info -and $info.PlaybackStatus.ToString() -eq 'Playing')
    if ($isBrowserOrYt -and $playing) { return $s }
    if ($isBrowserOrYt -and -not $preferred) { $preferred = $s }
    elseif (-not $isSpotify -and $playing -and -not $preferred) { $preferred = $s }
  }
  if ($preferred) { return $preferred }
  return $mgr.GetCurrentSession()
}

function Read-ThumbDataUrl($thumbRef) {
  if (-not $thumbRef) { return '' }
  try {
    $stream = Await ($thumbRef.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
    $size = [uint32]$stream.Size
    if ($size -le 0 -or $size -gt 4194304) { return '' }
    $reader = New-Object Windows.Storage.Streams.DataReader($stream)
    $loaded = Await ($reader.LoadAsync($size)) ([uint32])
    $bytes = New-Object byte[] $loaded
    $reader.ReadBytes($bytes)
    $ct = $stream.ContentType
    if (-not $ct) { $ct = 'image/jpeg' }
    $reader.Dispose()
    $stream.Dispose()
    return ('data:' + $ct + ';base64,' + [Convert]::ToBase64String($bytes))
  } catch {
    return ''
  }
}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq 'EXIT') { break }
  $trimmed = $line.Trim()
  if (-not $trimmed) { continue }

  try {
    $session = Pick-Session
    if ($trimmed -eq 'POLL') {
      if (-not $session) {
        [Console]::Out.WriteLine('{"hasSession":false}')
        [Console]::Out.Flush()
        continue
      }
      $props = Await ($session.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $info = $session.GetPlaybackInfo()
      $tl = $session.GetTimelineProperties()
      $title = if ($props.Title) { $props.Title } else { '' }
      $artist = if ($props.Artist) { $props.Artist } else { '' }
      $album = if ($props.AlbumTitle) { $props.AlbumTitle } else { '' }
      $status = if ($info) { $info.PlaybackStatus.ToString() } else { 'Closed' }
      $isPlaying = ($status -eq 'Playing')
      $endMs = if ($tl) { [math]::Max(0, [math]::Round($tl.EndTime.TotalMilliseconds)) } else { 0 }
      $posMs = if ($tl) { [math]::Max(0, [math]::Round($tl.Position.TotalMilliseconds)) } else { 0 }
      if ($isPlaying -and $tl -and $tl.LastUpdatedTime.Year -gt 2000) {
        $elapsed = ([DateTimeOffset]::UtcNow - $tl.LastUpdatedTime).TotalMilliseconds
        if ($elapsed -gt 0 -and $elapsed -lt 3600000) {
          $posMs = [math]::Round($posMs + $elapsed)
        }
      }
      if ($endMs -gt 0 -and $posMs -gt $endMs) { $posMs = $endMs }

      $thumbKey = $title + '|' + $artist
      if ($title -and $thumbKey -ne $lastThumbKey) {
        $lastThumbKey = $thumbKey
        $lastThumbDataUrl = Read-ThumbDataUrl $props.Thumbnail
      } elseif (-not $title) {
        $lastThumbKey = ''
        $lastThumbDataUrl = ''
      }

      $shuffle = $false
      if ($info -and $null -ne $info.IsShuffleActive) { $shuffle = [bool]$info.IsShuffleActive }
      $repeat = 'off'
      if ($info -and $null -ne $info.AutoRepeatMode) {
        $rm = $info.AutoRepeatMode.ToString()
        if ($rm -eq 'Track') { $repeat = 'track' }
        elseif ($rm -eq 'List') { $repeat = 'context' }
      }

      $payload = @{
        hasSession = $true
        app = $session.SourceAppUserModelId
        title = $title
        artist = $artist
        album = $album
        art = $lastThumbDataUrl
        isPlaying = $isPlaying
        posMs = $posMs
        endMs = $endMs
        shuffle = $shuffle
        repeat = $repeat
      } | ConvertTo-Json -Compress
      [Console]::Out.WriteLine($payload)
      [Console]::Out.Flush()
      continue
    }

    if ($trimmed.StartsWith('CMD:')) {
      if (-not $session) {
        [Console]::Out.WriteLine('{"ok":false,"error":"No active browser media session found. Play a track in YouTube Music first."}')
        [Console]::Out.Flush()
        continue
      }
      $parts = $trimmed.Substring(4).Split(':')
      $act = $parts[0]
      $arg = if ($parts.Count -gt 1) { $parts[1] } else { '0' }
      $ok = $false
      if ($act -eq 'play') { $ok = Await ($session.TryPlayAsync()) ([bool]) }
      elseif ($act -eq 'pause') { $ok = Await ($session.TryPauseAsync()) ([bool]) }
      elseif ($act -eq 'next') { $ok = Await ($session.TrySkipNextAsync()) ([bool]) }
      elseif ($act -eq 'previous') { $ok = Await ($session.TrySkipPreviousAsync()) ([bool]) }
      elseif ($act -eq 'seek') {
        $ticks = [int64]([double]$arg * 10000)
        $ok = Await ($session.TryChangePlaybackPositionAsync($ticks)) ([bool])
      }
      elseif ($act -eq 'shuffle') {
        $flag = ($arg -eq '1')
        $ok = Await ($session.TryChangeShuffleActiveAsync($flag)) ([bool])
      }
      elseif ($act -eq 'repeat') {
        $mode = [Windows.Media.MediaPlaybackAutoRepeatMode]::None
        if ($arg -eq '1') { $mode = [Windows.Media.MediaPlaybackAutoRepeatMode]::List }
        elseif ($arg -eq '2') { $mode = [Windows.Media.MediaPlaybackAutoRepeatMode]::Track }
        $ok = Await ($session.TryChangeAutoRepeatModeAsync($mode)) ([bool])
      }
      $resJson = (@{ ok = [bool]$ok } | ConvertTo-Json -Compress)
      [Console]::Out.WriteLine($resJson)
      [Console]::Out.Flush()
      continue
    }
  } catch {
    $errMsg = $_.Exception.Message
    $errJson = (@{ ok = $false; hasSession = $false; error = $errMsg } | ConvertTo-Json -Compress)
    [Console]::Out.WriteLine($errJson)
    [Console]::Out.Flush()
  }
}
`;

function ensureWorker(): ChildProcessWithoutNullStreams {
  if (psProcess && !psProcess.killed) {
    return psProcess;
  }

  const encoded = Buffer.from(SMTC_WORKER_SCRIPT, 'utf16le').toString('base64');
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
    {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    }
  );

  psStdoutBuffer = '';
  child.stdout.on('data', (chunk: Buffer) => {
    psStdoutBuffer += chunk.toString('utf8');
    let idx = psStdoutBuffer.indexOf('\n');
    while (idx !== -1) {
      const line = psStdoutBuffer.slice(0, idx).trim();
      psStdoutBuffer = psStdoutBuffer.slice(idx + 1);
      if (line) {
        const waiter = pendingQueue.shift();
        if (waiter) waiter.resolve(line);
      }
      idx = psStdoutBuffer.indexOf('\n');
    }
  });

  child.on('exit', () => {
    psProcess = null;
    const err = new Error('Windows Media Session worker exited.');
    while (pendingQueue.length > 0) {
      pendingQueue.shift()?.reject(err);
    }
  });

  psProcess = child;
  return child;
}

function sendWorkerCommand(cmd: string, timeoutMs = 4000): Promise<string> {
  if (process.platform !== 'win32') {
    return Promise.reject(new Error('System Media Sync is currently supported on Windows.'));
  }
  const child = ensureWorker();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const idx = pendingQueue.findIndex((p) => p.resolve === onResolve);
      if (idx !== -1) pendingQueue.splice(idx, 1);
      reject(new Error('Windows Media Session timed out.'));
    }, timeoutMs);

    const onResolve = (line: string) => {
      clearTimeout(timer);
      resolve(line);
    };
    const onReject = (err: Error) => {
      clearTimeout(timer);
      reject(err);
    };

    pendingQueue.push({ resolve: onResolve, reject: onReject });
    child.stdin.write(`${cmd}\n`);
  });
}

export function setYtMusicAppQuitting(quitting: boolean): void {
  if (quitting && psProcess && !psProcess.killed) {
    try {
      psProcess.stdin.write('EXIT\n');
      psProcess.kill();
    } catch {
      // Ignore cleanup errors
    }
    psProcess = null;
  }
}

export async function getYtMusicStatus(): Promise<YtMusicConnectionStatus> {
  return {
    connected: isConnected,
    isOpen: false,
    signedIn: isConnected,
    accountName: lastSourceApp,
    avatarUrl: null,
    error: lastError,
  };
}

export async function connectYtMusic(): Promise<YtMusicConnectionStatus> {
  if (process.platform !== 'win32' && process.platform !== 'darwin') {
    lastError = 'System Media Sync is currently supported on Windows and macOS.';
    isConnected = false;
    return getYtMusicStatus();
  }
  lastError = null;
  isConnected = true;
  if (process.platform === 'win32') {
    ensureWorker();
  }
  return getYtMusicStatus();
}

export async function openYtMusicPlayer(): Promise<YtMusicConnectionStatus> {
  await shell.openExternal(YT_MUSIC_URL);
  return getYtMusicStatus();
}

export async function hideYtMusicPlayer(): Promise<YtMusicConnectionStatus> {
  return getYtMusicStatus();
}

export async function disconnectYtMusic(): Promise<YtMusicConnectionStatus> {
  isConnected = false;
  lastError = null;
  lastSourceApp = null;
  recentTracks = [];
  lastRecordedTrackId = null;

  if (psProcess && !psProcess.killed) {
    try {
      psProcess.stdin.write('EXIT\n');
      psProcess.kill();
    } catch {
      // Ignore cleanup errors
    }
    psProcess = null;
  }

  return getYtMusicStatus();
}

interface SmtcPollPayload {
  hasSession?: boolean;
  app?: string;
  title?: string;
  artist?: string;
  album?: string;
  art?: string;
  isPlaying?: boolean;
  posMs?: number;
  endMs?: number;
  shuffle?: boolean;
  repeat?: 'off' | 'track' | 'context';
  error?: string;
}

const MAC_POLL_JXA = `
const se = Application("System Events");
const running = new Set(se.processes.name());
const chromiumApps = ["Google Chrome", "Brave Browser", "Microsoft Edge", "Arc"];
const JS_READ = "(function(){var t=document.querySelector('ytmusic-player-bar .title');var b=document.querySelector('ytmusic-player-bar .byline');var img=document.querySelector('ytmusic-player-bar img.image');var v=document.querySelector('video');return JSON.stringify({title:t?t.textContent.trim():'',byline:b?b.textContent.trim():'',art:img?img.src:'',isPlaying:v?!v.paused:false,posMs:v?Math.round((v.currentTime||0)*1000):0,endMs:v&&isFinite(v.duration)?Math.round(v.duration*1000):180000});})()";

function parseByline(raw) {
  const parts = String(raw || "").split(/[•·]/).map(s => s.trim()).filter(Boolean);
  const artist = (parts[0] || "YouTube Music").replace(/\\s*-\\s*Topic$/i, "").trim();
  const second = parts[1] || "";
  const isStats = /\\b(views?|likes?|subscribers?)\\b/i.test(second) || /^\\d{4}$/.test(second);
  const album = isStats || !second ? "" : second;
  return { artist, album };
}

function pollResult() {
  for (const name of chromiumApps) {
    if (!running.has(name)) continue;
    try {
      const app = Application(name);
      const wins = app.windows();
      for (let wi = 0; wi < wins.length; wi++) {
        const tabs = wins[wi].tabs();
        for (let ti = 0; ti < tabs.length; ti++) {
          const url = String(tabs[ti].url() || "");
          if (url.indexOf("music.youtube.com") === -1) continue;
          try {
            const raw = tabs[ti].execute({ javascript: JS_READ });
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed.title) {
                const meta = parseByline(parsed.byline);
                return JSON.stringify({
                  hasSession: true,
                  app: name,
                  title: parsed.title,
                  artist: meta.artist,
                  album: meta.album,
                  art: parsed.art || "",
                  isPlaying: Boolean(parsed.isPlaying),
                  posMs: parsed.posMs || 0,
                  endMs: parsed.endMs || 180000
                });
              }
            }
          } catch (jsErr) {
            const tabTitle = String(tabs[ti].title() || "").replace(/\\s*-\\s*YouTube Music$/i, "").trim();
            if (tabTitle && tabTitle !== "YouTube Music") {
              return JSON.stringify({
                hasSession: true,
                app: name,
                title: tabTitle,
                artist: "YouTube Music",
                album: "",
                art: "",
                isPlaying: true,
                posMs: 0,
                endMs: 180000
              });
            }
          }
        }
      }
    } catch (e) {}
  }
  if (running.has("Safari")) {
    try {
      const safari = Application("Safari");
      const wins = safari.windows();
      for (let wi = 0; wi < wins.length; wi++) {
        const tabs = wins[wi].tabs();
        for (let ti = 0; ti < tabs.length; ti++) {
          const url = String(tabs[ti].url() || "");
          if (url.indexOf("music.youtube.com") === -1) continue;
          try {
            const raw = safari.doJavaScript(JS_READ, { in: tabs[ti] });
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed.title) {
                const meta = parseByline(parsed.byline);
                return JSON.stringify({
                  hasSession: true,
                  app: "Safari",
                  title: parsed.title,
                  artist: meta.artist,
                  album: meta.album,
                  art: parsed.art || "",
                  isPlaying: Boolean(parsed.isPlaying),
                  posMs: parsed.posMs || 0,
                  endMs: parsed.endMs || 180000
                });
              }
            }
          } catch (e) {}
        }
      }
    } catch (e) {}
  }
  return JSON.stringify({ hasSession: false });
}
pollResult();
`;

function runJxa(script: string, timeoutMs = 2500): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('osascript', ['-l', 'JavaScript', '-e', script], { timeout: timeoutMs }, (err, stdout) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(stdout.trim());
    });
  });
}

function buildMacControlJxa(action: string, value: number): string {
  const jsCmd =
    action === 'play'
      ? "var v=document.querySelector('video');if(v)v.play();"
      : action === 'pause'
        ? "var v=document.querySelector('video');if(v)v.pause();"
        : action === 'next'
          ? "var b=document.querySelector('ytmusic-player-bar .next-button');if(b)b.click();"
          : action === 'previous'
            ? "var b=document.querySelector('ytmusic-player-bar .previous-button');if(b)b.click();"
            : action === 'seek'
              ? `var v=document.querySelector('video');if(v)v.currentTime=${Math.max(0, value / 1000).toFixed(3)};`
              : '';
  return `
const se = Application("System Events");
const running = new Set(se.processes.name());
const chromiumApps = ["Google Chrome", "Brave Browser", "Microsoft Edge", "Arc"];
const JS_CMD = ${JSON.stringify(jsCmd)};
function runCtrl() {
  if (!JS_CMD) return JSON.stringify({ ok: false, error: "Action not supported on macOS browser sync." });
  for (const name of chromiumApps) {
    if (!running.has(name)) continue;
    try {
      const app = Application(name);
      const wins = app.windows();
      for (let wi = 0; wi < wins.length; wi++) {
        const tabs = wins[wi].tabs();
        for (let ti = 0; ti < tabs.length; ti++) {
          const url = String(tabs[ti].url() || "");
          if (url.indexOf("music.youtube.com") === -1) continue;
          tabs[ti].execute({ javascript: JS_CMD });
          return JSON.stringify({ ok: true });
        }
      }
    } catch (e) {}
  }
  if (running.has("Safari")) {
    try {
      const safari = Application("Safari");
      const wins = safari.windows();
      for (let wi = 0; wi < wins.length; wi++) {
        const tabs = wins[wi].tabs();
        for (let ti = 0; ti < tabs.length; ti++) {
          const url = String(tabs[ti].url() || "");
          if (url.indexOf("music.youtube.com") === -1) continue;
          safari.doJavaScript(JS_CMD, { in: tabs[ti] });
          return JSON.stringify({ ok: true });
        }
      }
    } catch (e) {}
  }
  return JSON.stringify({ ok: false, error: "No active YouTube Music browser tab found." });
}
runCtrl();
`;
}

function formatAppLabel(rawApp?: string): string {
  if (!rawApp) return 'Browser Media Session';
  const lower = rawApp.toLowerCase();
  if (lower.includes('chrome')) return 'Chrome (System Media)';
  if (lower.includes('msedge') || lower.includes('edge')) return 'Edge (System Media)';
  if (lower.includes('brave')) return 'Brave (System Media)';
  if (lower.includes('arc')) return 'Arc (System Media)';
  if (lower.includes('safari')) return 'Safari (System Media)';
  if (lower.includes('firefox')) return 'Firefox (System Media)';
  if (lower.includes('opera')) return 'Opera (System Media)';
  if (lower.includes('youtube')) return 'YouTube Music PWA';
  return process.platform === 'darwin' ? 'macOS Media Session' : 'Windows Media Session';
}

export async function getYtMusicPlayback(): Promise<YtPlaybackState> {
  if (!isConnected) {
    return {
      isPlaying: false,
      progressMs: 0,
      timestamp: Date.now(),
      track: null,
      device: null,
      hasActiveDevice: false,
      isDemoMode: false,
      error: null,
    };
  }

  try {
    const raw =
      process.platform === 'darwin'
        ? await runJxa(MAC_POLL_JXA)
        : await sendWorkerCommand('POLL');
    const data = JSON.parse(raw) as SmtcPollPayload;

    if (!data.hasSession || !data.title) {
      return {
        isPlaying: false,
        progressMs: 0,
        timestamp: Date.now(),
        track: null,
        device: {
          id: process.platform === 'darwin' ? 'macos-media' : 'windows-smtc',
          name: process.platform === 'darwin' ? 'macOS Media Session' : 'Windows Media Session',
          type: 'Computer',
          isActive: true,
          volumePercent: 100,
        },
        hasActiveDevice: false,
        isDemoMode: false,
        error: null,
      };
    }

    lastSourceApp = formatAppLabel(data.app);
    const title = data.title.trim();
    const artist = (data.artist || 'YouTube Music').trim();
    const idSeed = `${title}::${artist}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    const track: YtTrackMetadata = {
      id: `ytm:${idSeed}`,
      uri: YT_MUSIC_URL,
      title,
      artist,
      artists: artist.split(/,|&/).map((s) => s.trim()).filter(Boolean),
      album: (data.album || 'YouTube Music').trim(),
      albumArtUrl: data.art || '',
      durationMs: Math.max(1000, data.endMs ?? 180_000),
      explicit: false,
      externalUrl: YT_MUSIC_URL,
    };

    if (track.id !== lastRecordedTrackId) {
      lastRecordedTrackId = track.id;
      recentTracks = [
        {
          id: `${track.id}-${Date.now()}`,
          playedAt: new Date().toISOString(),
          track,
        },
        ...recentTracks.filter((item) => item.track.id !== track.id),
      ].slice(0, 30);
    }

    return {
      isPlaying: Boolean(data.isPlaying),
      progressMs: Math.max(0, data.posMs ?? 0),
      timestamp: Date.now(),
      track,
      device: {
        id: process.platform === 'darwin' ? 'macos-media' : 'windows-smtc',
        name: lastSourceApp,
        type: 'Computer',
        isActive: true,
        volumePercent: 100,
      },
      hasActiveDevice: true,
      isDemoMode: false,
      shuffleState: Boolean(data.shuffle),
      repeatState: data.repeat ?? 'off',
      error: null,
    };
  } catch (err: unknown) {
    lastError = err instanceof Error ? err.message : 'Failed to read Windows Media Session.';
    return {
      isPlaying: false,
      progressMs: 0,
      timestamp: Date.now(),
      track: null,
      device: null,
      hasActiveDevice: false,
      isDemoMode: false,
      error: lastError,
    };
  }
}

export async function getYtMusicRecentlyPlayed(limit = 20): Promise<YtRecentlyPlayedItem[]> {
  return recentTracks.slice(0, limit);
}

export async function controlYtMusicPlayback(
  action: 'play' | 'pause' | 'next' | 'previous' | 'seek' | 'volume' | 'shuffle' | 'repeat',
  value?: number,
  _uri?: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isConnected) {
    return { ok: false, error: 'YouTube Music sync is not connected.' };
  }

  if (action === 'volume') {
    return {
      ok: false,
      error: 'Volume is controlled in your browser or Windows mixer during System Media Sync.',
    };
  }

  try {
    const safeVal = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
    const raw =
      process.platform === 'darwin'
        ? await runJxa(buildMacControlJxa(action, safeVal))
        : await sendWorkerCommand(`CMD:${action}:${safeVal}`);
    const parsed = JSON.parse(raw) as { ok?: boolean; error?: string };
    return {
      ok: Boolean(parsed.ok),
      error: parsed.error || (parsed.ok ? undefined : `Action "${action}" is not supported by this browser session.`),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Media control failed.',
    };
  }
}

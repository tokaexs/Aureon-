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
let lastKnownVolumePercent = 100;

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

$volReady = $false
try {
  $csVol = @'
using System;
using System.Runtime.InteropServices;

public static class CleflyricAudioVol {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
  private class MMDeviceEnumerator {}

  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
  }

  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IMMDevice {
    int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
  }

  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  private interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr pNotify);
    int UnregisterControlChangeNotify(IntPtr pNotify);
    int GetChannelCount(out uint pnChannelCount);
    int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
    int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
    int GetMasterVolumeLevel(out float pfLevelDB);
    int GetMasterVolumeLevelScalar(out float pfLevel);
    int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
    int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
    int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
    int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
    int GetMute(out bool pbMute);
  }

  private static IAudioEndpointVolume GetEndpoint() {
    var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
    IMMDevice dev;
    enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
    Guid iid = typeof(IAudioEndpointVolume).GUID;
    object obj;
    dev.Activate(ref iid, 23, IntPtr.Zero, out obj);
    return (IAudioEndpointVolume)obj;
  }

  public static int GetVolumePercent() {
    try {
      var ep = GetEndpoint();
      bool muted;
      ep.GetMute(out muted);
      if (muted) return 0;
      float level;
      ep.GetMasterVolumeLevelScalar(out level);
      return Math.Max(0, Math.Min(100, (int)Math.Round(level * 100f)));
    } catch {
      return -1;
    }
  }

  public static bool SetVolumePercent(int pct) {
    try {
      var ep = GetEndpoint();
      int clamped = Math.Max(0, Math.Min(100, pct));
      Guid ctx = Guid.Empty;
      if (clamped == 0) {
        ep.SetMasterVolumeLevelScalar(0f, ref ctx);
        ep.SetMute(true, ref ctx);
      } else {
        ep.SetMute(false, ref ctx);
        ep.SetMasterVolumeLevelScalar(clamped / 100f, ref ctx);
      }
      return true;
    } catch {
      return false;
    }
  }
}
'@
  Add-Type -TypeDefinition $csVol -Language CSharp -ErrorAction Stop | Out-Null
  $volReady = $true
} catch {
  $volReady = $false
}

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

      $volPct = if ($volReady) { [CleflyricAudioVol]::GetVolumePercent() } else { -1 }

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
        volume = $volPct
      } | ConvertTo-Json -Compress
      [Console]::Out.WriteLine($payload)
      [Console]::Out.Flush()
      continue
    }

    if ($trimmed.StartsWith('CMD:')) {
      $parts = $trimmed.Substring(4).Split(':')
      $act = $parts[0]
      $arg = if ($parts.Count -gt 1) { $parts[1] } else { '0' }
      if ($act -eq 'volume') {
        $vOk = if ($volReady) { [CleflyricAudioVol]::SetVolumePercent([int]$arg) } else { $false }
        $vErr = if ($vOk) { '' } else { 'Unable to adjust Windows system volume.' }
        $vJson = (@{ ok = [bool]$vOk; error = $vErr } | ConvertTo-Json -Compress)
        [Console]::Out.WriteLine($vJson)
        [Console]::Out.Flush()
        continue
      }
      if (-not $session) {
        [Console]::Out.WriteLine('{"ok":false,"error":"No active browser media session found. Play a track in YouTube Music first."}')
        [Console]::Out.Flush()
        continue
      }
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
  url?: string;
  isPlaying?: boolean;
  posMs?: number;
  endMs?: number;
  shuffle?: boolean;
  repeat?: 'off' | 'track' | 'context';
  volume?: number;
  vol?: number;
  error?: string;
}

const MAC_JS_READ = `(function(){
  var host = location.hostname || '';
  var isYtm = host.indexOf('music.youtube.com') !== -1;
  var v = document.querySelector('video.html5-main-video') || document.querySelector('video');
  if (isYtm) {
    var t = document.querySelector('ytmusic-player-bar .title');
    var b = document.querySelector('ytmusic-player-bar .byline');
    var img = document.querySelector('ytmusic-player-bar img.image');
    return JSON.stringify({
      isYtm: true,
      title: t ? t.textContent.trim() : '',
      byline: b ? b.textContent.trim() : '',
      art: img ? img.src : '',
      url: location.href,
      isPlaying: v ? !v.paused : false,
      posMs: v ? Math.round((v.currentTime || 0) * 1000) : 0,
      endMs: v && isFinite(v.duration) ? Math.round(v.duration * 1000) : 180000,
      vol: v ? Math.round((v.muted ? 0 : v.volume) * 100) : 100
    });
  }
  var ytTitleEl = document.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1 yt-formatted-string, ytd-reel-video-renderer[is-active] h2');
  var ytTitle = (ytTitleEl ? ytTitleEl.textContent : '').trim() || document.title.replace(/^\\(\\d+\\)\\s*/, '').replace(/\\s*-\\s*YouTube$/i, '').trim();
  var chEl = document.querySelector('#owner #channel-name a, ytd-channel-name#channel-name a, #upload-info #channel-name a, ytd-reel-video-renderer[is-active] ytd-channel-name a');
  var ch = (chEl ? chEl.textContent : '').trim() || 'YouTube';
  var vid = '';
  try {
    var u = new URL(location.href);
    vid = u.searchParams.get('v') || '';
    if (!vid) {
      var m = u.pathname.match(/\\/shorts\\/([^/?]+)/);
      if (m) vid = m[1];
    }
  } catch (e) {}
  var og = document.querySelector('meta[property="og:image"]');
  var art = vid ? ('https://i.ytimg.com/vi/' + vid + '/hqdefault.jpg') : (og ? (og.getAttribute('content') || '') : '');
  return JSON.stringify({
    isYtm: false,
    title: ytTitle,
    artist: ch,
    byline: '',
    art: art,
    url: location.href,
    isPlaying: v ? !v.paused : false,
    posMs: v ? Math.round((v.currentTime || 0) * 1000) : 0,
    endMs: v && isFinite(v.duration) ? Math.round(v.duration * 1000) : 180000,
    vol: v ? Math.round((v.muted ? 0 : v.volume) * 100) : 100
  });
})()`;

const MAC_POLL_JXA = `
const chromiumApps = ["Google Chrome", "Brave Browser", "Microsoft Edge", "Arc"];
const JS_READ = ${JSON.stringify(MAC_JS_READ)};

function isSupportedYtUrl(url) {
  return (
    url.indexOf("music.youtube.com") !== -1 ||
    url.indexOf("youtube.com/watch") !== -1 ||
    url.indexOf("youtube.com/shorts") !== -1
  );
}

function extractYtThumb(url) {
  const m = String(url || "").match(/[?&]v=([^&#]+)/) || String(url || "").match(/\\/shorts\\/([^/?#]+)/);
  return m ? ("https://i.ytimg.com/vi/" + m[1] + "/hqdefault.jpg") : "";
}

function parseByline(raw) {
  const parts = String(raw || "").split(/[•·]/).map(s => s.trim()).filter(Boolean);
  const artist = (parts[0] || "YouTube Music").replace(/\\s*-\\s*Topic$/i, "").trim();
  const second = parts[1] || "";
  const isStats = /\\b(views?|likes?|subscribers?)\\b/i.test(second) || /^\\d{4}$/.test(second);
  const album = isStats || !second ? "" : second;
  return { artist, album };
}

function buildPayload(appName, raw, fallbackTitle, url) {
  if (raw) {
    const parsed = JSON.parse(raw);
    if (parsed.title) {
      if (parsed.isYtm) {
        const meta = parseByline(parsed.byline);
        return {
          score: parsed.isPlaying ? 4 : 2,
          payload: {
            hasSession: true,
            app: appName,
            title: parsed.title,
            artist: meta.artist,
            album: meta.album,
            art: parsed.art || "",
            url: parsed.url || url,
            isPlaying: Boolean(parsed.isPlaying),
            posMs: parsed.posMs || 0,
            endMs: parsed.endMs || 180000,
            vol: typeof parsed.vol === "number" ? parsed.vol : undefined
          }
        };
      }
      return {
        score: parsed.isPlaying ? 3 : 1,
        payload: {
          hasSession: true,
          app: appName,
          title: parsed.title,
          artist: String(parsed.artist || "YouTube").replace(/\\s*-\\s*Topic$/i, "").trim() || "YouTube",
          album: "YouTube",
          art: parsed.art || "",
          url: parsed.url || url,
          isPlaying: Boolean(parsed.isPlaying),
          posMs: parsed.posMs || 0,
          endMs: parsed.endMs || 180000,
          vol: typeof parsed.vol === "number" ? parsed.vol : undefined
        }
      };
    }
  }
  const cleanFallback = String(fallbackTitle || "")
    .replace(/^\\(\\d+\\)\\s*/, "")
    .replace(/\\s*-\\s*YouTube Music$/i, "")
    .replace(/\\s*-\\s*YouTube$/i, "")
    .trim();
  if (cleanFallback && cleanFallback !== "YouTube Music" && cleanFallback !== "YouTube") {
    const isYtm = url.indexOf("music.youtube.com") !== -1;
    return {
      score: isYtm ? 2 : 1,
      payload: {
        hasSession: true,
        app: appName,
        title: cleanFallback,
        artist: isYtm ? "YouTube Music" : "YouTube",
        album: isYtm ? "" : "YouTube",
        art: isYtm ? "" : extractYtThumb(url),
        url: url,
        isPlaying: true,
        posMs: 0,
        endMs: 180000
      }
    };
  }
  return null;
}

function pollResult() {
  let best = null;
  for (const name of chromiumApps) {
    try {
      const app = Application(name);
      if (!app.running()) continue;
      const winUrls = app.windows.tabs.url();
      for (let wi = 0; wi < winUrls.length; wi++) {
        const urls = winUrls[wi] || [];
        for (let ti = 0; ti < urls.length; ti++) {
          const url = String(urls[ti] || "");
          if (!isSupportedYtUrl(url)) continue;
          const tab = app.windows[wi].tabs[ti];
          try {
            const raw = tab.execute({ javascript: JS_READ });
            const candidate = buildPayload(name, raw, tab.title(), url);
            if (candidate && (!best || candidate.score > best.score)) {
              best = candidate;
              if (best.score === 4) return JSON.stringify(best.payload);
            }
          } catch (jsErr) {
            const candidate = buildPayload(name, null, tab.title(), url);
            if (candidate && (!best || candidate.score > best.score)) {
              best = candidate;
            }
          }
        }
      }
    } catch (e) {}
  }
  try {
    const safari = Application("Safari");
    if (safari.running()) {
      const winUrls = safari.windows.tabs.url();
      for (let wi = 0; wi < winUrls.length; wi++) {
        const urls = winUrls[wi] || [];
        for (let ti = 0; ti < urls.length; ti++) {
          const url = String(urls[ti] || "");
          if (!isSupportedYtUrl(url)) continue;
          const tab = safari.windows[wi].tabs[ti];
          try {
            const raw = safari.doJavaScript(JS_READ, { in: tab });
            const candidate = buildPayload("Safari", raw, tab.name(), url);
            if (candidate && (!best || candidate.score > best.score)) {
              best = candidate;
              if (best.score === 4) return JSON.stringify(best.payload);
            }
          } catch (e) {
            const candidate = buildPayload("Safari", null, tab.name(), url);
            if (candidate && (!best || candidate.score > best.score)) {
              best = candidate;
            }
          }
        }
      }
    }
  } catch (e) {}
  return JSON.stringify(best ? best.payload : { hasSession: false });
}
pollResult();
`;

function runJxa(script: string, timeoutMs = 5000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('osascript', ['-l', 'JavaScript', '-e', script], { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr?.trim() || 'macOS browser media sync timed out.'));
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
          ? "var b=document.querySelector('ytmusic-player-bar .next-button, .ytp-next-button');if(b)b.click();"
          : action === 'previous'
            ? "var b=document.querySelector('ytmusic-player-bar .previous-button, .ytp-prev-button');if(b){b.click();}else{history.back();}"
            : action === 'seek'
              ? `var v=document.querySelector('video');if(v)v.currentTime=${Math.max(0, value / 1000).toFixed(3)};`
              : action === 'volume'
                ? `var v=document.querySelector('video');if(v){v.muted=${value <= 0 ? 'true' : 'false'};v.volume=${Math.max(0, Math.min(1, value / 100)).toFixed(3)};}`
                : '';
  return `
const chromiumApps = ["Google Chrome", "Brave Browser", "Microsoft Edge", "Arc"];
const JS_CMD = ${JSON.stringify(jsCmd)};
function isSupportedYtUrl(url) {
  return (
    url.indexOf("music.youtube.com") !== -1 ||
    url.indexOf("youtube.com/watch") !== -1 ||
    url.indexOf("youtube.com/shorts") !== -1
  );
}
function runCtrl() {
  if (!JS_CMD) return JSON.stringify({ ok: false, error: "Action not supported on macOS browser sync." });
  for (const name of chromiumApps) {
    try {
      const app = Application(name);
      if (!app.running()) continue;
      const winUrls = app.windows.tabs.url();
      for (let wi = 0; wi < winUrls.length; wi++) {
        const urls = winUrls[wi] || [];
        for (let ti = 0; ti < urls.length; ti++) {
          const url = String(urls[ti] || "");
          if (!isSupportedYtUrl(url)) continue;
          app.windows[wi].tabs[ti].execute({ javascript: JS_CMD });
          return JSON.stringify({ ok: true });
        }
      }
    } catch (e) {}
  }
  try {
    const safari = Application("Safari");
    if (safari.running()) {
      const winUrls = safari.windows.tabs.url();
      for (let wi = 0; wi < winUrls.length; wi++) {
        const urls = winUrls[wi] || [];
        for (let ti = 0; ti < urls.length; ti++) {
          const url = String(urls[ti] || "");
          if (!isSupportedYtUrl(url)) continue;
          safari.doJavaScript(JS_CMD, { in: safari.windows[wi].tabs[ti] });
          return JSON.stringify({ ok: true });
        }
      }
    }
  } catch (e) {}
  return JSON.stringify({ ok: false, error: "No active YouTube or YouTube Music browser tab found." });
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
      uri: data.url || YT_MUSIC_URL,
      title,
      artist,
      artists: artist.split(/,|&/).map((s) => s.trim()).filter(Boolean),
      album: (data.album || 'YouTube Music').trim(),
      albumArtUrl: data.art || '',
      durationMs: Math.max(1000, data.endMs ?? 180_000),
      explicit: false,
      externalUrl: data.url || YT_MUSIC_URL,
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

    const compensatedPosMs = Math.max(0, data.posMs ?? 0);
    const rawVol = typeof data.volume === 'number' && data.volume >= 0
      ? data.volume
      : typeof data.vol === 'number' && data.vol >= 0
        ? data.vol
        : null;
    if (rawVol !== null) {
      lastKnownVolumePercent = Math.max(0, Math.min(100, Math.round(rawVol)));
    }

    return {
      isPlaying: Boolean(data.isPlaying),
      progressMs: compensatedPosMs,
      timestamp: Date.now(),
      track,
      device: {
        id: process.platform === 'darwin' ? 'macos-media' : 'windows-smtc',
        name: lastSourceApp,
        type: 'Computer',
        isActive: true,
        volumePercent: lastKnownVolumePercent,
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

  if (action === 'volume' && typeof value === 'number' && Number.isFinite(value)) {
    lastKnownVolumePercent = Math.max(0, Math.min(100, Math.round(value)));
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

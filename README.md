# CLEFLYRIC

**Your music. Your visual universe.**

CLEFLYRIC is an immersive desktop music experience built with Electron, React, TypeScript, Vite, and Three.js. It combines live music playback with reactive visualizers, synchronized lyrics, dynamic artwork palettes, and a polished liquid-glass interface.

## Features

- **Spotify integration** with OAuth 2.0 PKCE, playlist browsing, recently played tracks, and playback controls.
- **YouTube Music system-media sync** on Windows and macOS, with browser/PWA playback metadata and transport controls.
- **Twelve visual modes**, including Ambient, Party, Lyrics, Star, 3D Universe, Particle Dissolve, Watercolor, Scrapbook, Kinetic Flow, Neon Cards, Editorial OS, and Studio UI.
- **Synced lyric rendering** through an optional licensed lyrics provider, with clearly separated demo lyrics.
- **Artwork-driven themes** that extract colors from the current track and adapt the interface and visualizer palette.
- **Playback tools** including queue, search, favorites, custom playlists, shuffle, repeat, seeking, volume, and mini-player mode.
- **Performance controls** for high, balanced, or low-power rendering, reduced motion, and metadata reactivity.
- **Native desktop UX** with a frameless window, system tray, fullscreen controls, keyboard shortcuts, and macOS/Windows packaging.

## Supported Platforms

- Windows 10/11, x64
- macOS on Apple Silicon and Intel

YouTube Music sync is provided through the operating system media session. Spotify playback requires a Spotify account with an active device; Premium is generally required for remote playback controls.

## Tech Stack

- Electron 33
- React 19
- TypeScript
- Vite 6
- Tailwind CSS 4
- Zustand
- TanStack React Query
- React Three Fiber and Three.js
- Framer Motion
- electron-builder

## Project Structure

```text
electron/
  main.ts                 # Application window, menus, tray, and lifecycle
  preload.ts              # Restricted contextBridge API
  ipc/handlers.ts         # Validated IPC handlers
  services/
    spotify.ts            # Spotify OAuth, API, playback, and playlists
    ytmusic.ts            # Windows/macOS system-media session sync
    lyrics.ts             # Licensed and demo lyrics providers
    store.ts              # Settings and encrypted Spotify token storage

src/
  components/             # Layout, liquid-glass controls, and playback UI
  features/               # Lyrics stages and Three.js visualizers
  hooks/                  # Playback sync and keyboard shortcuts
  pages/                  # App screens
  services/               # Electron renderer bridge
  store/                  # Zustand application state
  utils/                  # Artwork palettes, themes, formatting, and timing
```

## Getting Started

### Prerequisites

- Node.js 18 or newer
- npm
- Windows or macOS

### Install

```bash
npm install
```

### Run in Development

```bash
npm run dev
```

This starts the Vite renderer and Electron process with live development output.

### Configure Spotify

1. Create an application in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Add this redirect URI:

   ```text
   http://127.0.0.1:43821/callback
   ```

3. Copy `.env.example` to `.env` and set `SPOTIFY_CLIENT_ID`, or enter the Client ID in CLEFLYRIC's connection/settings screen.

CLEFLYRIC uses OAuth 2.0 PKCE and does not require or store a Spotify client secret.

### Environment Variables

| Variable | Description | Default |
| --- | --- | --- |
| `SPOTIFY_CLIENT_ID` | Spotify OAuth application Client ID | Optional; can be stored in Settings |
| `CLEFLYRIC_OAUTH_PORT` | Local loopback port for Spotify OAuth | `43821` |
| `LYRICS_API_URL` | Licensed lyrics API endpoint | `https://lrclib.net/api/get` |

Never commit `.env` or Spotify tokens to source control.

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Run Electron and Vite in development mode |
| `npm run typecheck` | Type-check renderer and Electron code |
| `npm run lint` | Lint TypeScript and TSX source |
| `npm run build` | Build renderer and Electron bundles |
| `npm run preview` | Build and launch the Electron app |
| `npm run dist:win` | Create a Windows NSIS installer |
| `npm run dist:mac` | Create macOS DMG and ZIP packages |
| `npm run dist:all` | Build Windows and macOS packages |

Build artifacts are written to `release/`.

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `F` or `F11` | Toggle fullscreen |
| `Esc` | Exit fullscreen |
| `1` | Ambient |
| `2` | Party |
| `3` | Lyrics |
| `4` | 3D Universe |
| `5` | Star |
| `Space` | Play or pause |
| `Cmd/Ctrl + Shift + Space` | Play or pause |
| `Cmd/Ctrl + Left` | Previous track |
| `Cmd/Ctrl + Right` | Next track |
| `Cmd/Ctrl + K` or `/` | Open global search |
| `Q` | Toggle queue |
| `Cmd/Ctrl + ,` | Open Settings |

## Lyrics

The lyrics service supports a licensed REST provider and demo-only mock lyrics.

- Demo tracks use mock lyrics for previewing the visualizer.
- Live tracks are looked up through LRCLIB by default.
- A custom provider endpoint can be configured in Settings or with `LYRICS_API_URL`.
- CLEFLYRIC does not scrape or extract copyrighted lyrics.

## Privacy and Security

- Spotify tokens are stored locally using Electron `safeStorage` when OS encryption is available.
- IPC requests are validated and limited to trusted local renderer origins.
- CLEFLYRIC does not record or extract audio streams.
- Visuals use playback metadata and album artwork, not captured audio.

## License

MIT, as declared in `package.json`.

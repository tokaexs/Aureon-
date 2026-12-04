# SONORA — The Immersive Music Experience

**YOUR MUSIC. YOUR VISUAL UNIVERSE.**

SONORA is a cross-platform desktop music visualization application for **macOS** (Apple Silicon & Intel) and **Windows** (10/11) built with Electron, React, TypeScript, Vite, Tailwind CSS, Framer Motion, Three.js / React Three Fiber, Zustand, and React Query.

---

## Architecture

```
sonora/
  electron/
    main.ts                 # Electron BrowserWindow, menu, tray, single-instance lock
    preload.ts              # Strict contextBridge API (contextIsolation: true, sandbox: true)
    ipc/handlers.ts         # Validated IPC handlers & sender verification
    services/
      spotify.ts            # OAuth 2.0 PKCE loopback server, token refresh, Spotify Web API
      lyrics.ts             # Modular licensed lyrics client + clearly labeled Demo mock lyrics
      store.ts              # Encrypted token storage (safeStorage) & JSON settings
  src/
    components/
      layout/               # Custom frameless TitleBar & floating NavigationRail
      playback/             # PlaybackDock with scrubber, transport controls, mode switcher
    features/
      lyrics/               # LyricsStage (cinematic centered typography & synced highlights)
      visualizers/          # VisualEngine + 4 lazy-loaded Three.js/R3F scenes (Ambient, Party, Lyrics, 3D Universe)
    hooks/                  # useSpotifySync, useLyricsQuery, useKeyboardShortcuts
    pages/                  # Welcome, ConnectSpotify, NowPlaying, Visualizers, RecentlyPlayed, Settings
    services/               # electronBridge & offline Studio Demo track catalog
    store/                  # Zustand state store
    utils/                  # Dynamic album artwork color extractor & formatters
  assets/                   # System tray icon
  build/                    # App icon for electron-builder
  electron-builder.yml      # macOS DMG (arm64/x64) & Windows NSIS EXE packaging config
```

---

## Spotify Developer Dashboard Configuration

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and create a new application.
2. Under **Redirect URIs**, add:
   ```
   http://127.0.0.1:43821/callback
   ```
3. Under **APIs used**, select **Web API**.
4. Copy your **Client ID** (SONORA uses **OAuth 2.0 PKCE**, so no Client Secret is needed or stored).
5. Either:
   - Copy `.env.example` to `.env` and set `SPOTIFY_CLIENT_ID=your_client_id`, **or**
   - Enter your Client ID directly on the **Spotify Connection** or **Settings** screen inside SONORA.

---

## Environment Variables

See `.env.example`:

| Variable | Description | Default |
| --- | --- | --- |
| `SPOTIFY_CLIENT_ID` | Spotify OAuth 2.0 Client ID (PKCE) | *(optional if entered in Settings)* |
| `SONORA_OAUTH_PORT` | Local loopback port for OAuth callback | `43821` |
| `LYRICS_API_URL` | Optional licensed lyrics REST endpoint | *(empty — disabled by default)* |

---

## Development Commands

```bash
# Install dependencies
npm install

# Run Electron + Vite in development mode
npm run dev

# Run TypeScript checks (renderer + electron main)
npm run typecheck

# Run ESLint
npm run lint

# Build production bundles (dist/ and dist-electron/)
npm run build

# Preview production Electron build locally
npm run preview
```

---

## Building Desktop Installers

### macOS (DMG & ZIP for Apple Silicon `arm64` + Intel `x64`)

```bash
npm run dist:mac
```

Outputs are written to `release/`.

### Windows (NSIS `.exe` installer for Windows 10/11 `x64`)

```bash
npm run dist:win
```

Outputs are written to `release/`. (Can be built natively on Windows or via Wine/Docker on macOS/Linux.)

---

## Keyboard Shortcuts

- `F` or `Ctrl+Cmd+F` (macOS) / `F11` (Windows): Toggle Fullscreen
- `1` / `2` / `3` / `4` (or `Cmd/Ctrl + 1..4`): Switch between **Ambient**, **Party**, **Lyrics**, and **3D Universe**
- `Space` or `Cmd/Ctrl + Shift + Space`: Play / Pause
- `Cmd/Ctrl + Left` / `Cmd/Ctrl + Right`: Previous / Next Track
- `Cmd/Ctrl + ,`: Open Settings

---

## External API Requirements & Known Limitations

- **Spotify Web API Compliance**: SONORA never captures, records, or extracts Spotify audio streams. Visuals are driven by permitted playback metadata, playback state, and dynamic color palettes extracted from album artwork.
- **Active Device & Premium**: Playback transport controls (`play`, `pause`, `next`, `previous`, `seek`, `volume`) require a **Spotify Premium** account and an active Spotify playback device (Desktop, Web Player, or Mobile). If no device is active, SONORA gracefully displays a missing-device state or lets you explore **Studio Demo Mode**.
- **Lyrics**: SONORA never scrapes copyrighted lyrics. Demo Mode includes clearly labeled mock lyrics for previewing the Lyrics experience; live Spotify tracks require enabling a properly licensed lyrics API endpoint in **Settings**.
- **Auto-Updates**: `electron-builder.yml` and IPC update checks are structured for `electron-updater` once a release distribution feed (`publish` block) is configured.

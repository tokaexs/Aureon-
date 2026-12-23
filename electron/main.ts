import {
  app,
  BrowserWindow,
  desktopCapturer,
  Menu,
  MenuItemConstructorOptions,
  nativeImage,
  session,
  shell,
  Tray,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { registerIpcHandlers } from './ipc/handlers';
import { emitWindowStateTo, isWindowFullscreenOrSpanning, setAppFullscreen } from './services/fullscreen';
import { closeSpotifyOnAppExit, launchSpotifyInBackground } from './services/spotifyCompanion';
import { setYtMusicAppQuitting } from './services/ytmusic';

function loadEnvFile(): void {
  const candidates = [
    path.join(process.cwd(), '.env'),
    path.join(app.getAppPath(), '.env'),
  ];
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
    break;
  }
}

loadEnvFile();

// Prevent Electron 33 / Chromium 130 macOS ANGLE-Metal ProduceOverlay mailbox errors
// and suppress benign ANGLE-GL eglQueryDeviceAttribEXT stderr spam.
if (process.platform === 'darwin') {
  app.commandLine.appendSwitch('disable-features', 'SkiaGraphite,CanvasOopRasterization');
  app.commandLine.appendSwitch('use-angle', 'gl');
  app.commandLine.appendSwitch('log-level', '3');
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

const isDev = process.env.NODE_ENV === 'development';

function getAssetPath(...segments: string[]): string {
  if (isDev) {
    return path.join(process.cwd(), ...segments);
  }
  return path.join(app.getAppPath(), ...segments);
}

function sendShortcut(action: string): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('cleflyric:shortcut-action', action);
  }
}

function emitWindowState(): void {
  emitWindowStateTo(mainWindow);
}

function buildAppMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              {
                label: 'Settings',
                accelerator: 'CmdOrCtrl+,',
                click: () => sendShortcut('open-settings'),
              },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const },
            ],
          },
        ]
      : []),
    {
      label: 'Playback',
      submenu: [
        {
          label: 'Play / Pause',
          accelerator: 'CmdOrCtrl+Shift+Space',
          click: () => sendShortcut('toggle-play'),
        },
        {
          label: 'Next Track',
          accelerator: 'CmdOrCtrl+Right',
          click: () => sendShortcut('next-track'),
        },
        {
          label: 'Previous Track',
          accelerator: 'CmdOrCtrl+Left',
          click: () => sendShortcut('prev-track'),
        },
      ],
    },
    {
      label: 'Visualizers',
      submenu: [
        {
          label: 'Ambient',
          accelerator: 'CmdOrCtrl+1',
          click: () => sendShortcut('viz-ambient'),
        },
        {
          label: 'Party',
          accelerator: 'CmdOrCtrl+2',
          click: () => sendShortcut('viz-party'),
        },
        {
          label: 'Lyrics',
          accelerator: 'CmdOrCtrl+3',
          click: () => sendShortcut('viz-lyrics'),
        },
        {
          label: '3D Universe',
          accelerator: 'CmdOrCtrl+4',
          click: () => sendShortcut('viz-universe'),
        },
        {
          label: 'Star Mode',
          accelerator: 'CmdOrCtrl+5',
          click: () => sendShortcut('viz-star'),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Toggle Fullscreen',
          accelerator: isMac ? 'Ctrl+Cmd+F' : 'F11',
          click: () => {
            if (mainWindow) {
              setAppFullscreen(mainWindow, !isWindowFullscreenOrSpanning(mainWindow));
            }
          },
        },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        ...(isDev ? [{ role: 'toggleDevTools' as const }] : []),
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac ? [{ type: 'separator' as const }, { role: 'front' as const }] : [{ role: 'close' as const }]),
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

function createTray(): void {
  try {
    const iconPath = getAssetPath('assets', 'tray-icon.png');
    let icon = fs.existsSync(iconPath)
      ? nativeImage.createFromPath(iconPath)
      : nativeImage.createEmpty();

    if (process.platform === 'darwin' && !icon.isEmpty()) {
      icon = icon.resize({ width: 18, height: 18 });
      icon.setTemplateImage(true);
    }

    tray = new Tray(icon);
    tray.setToolTip('CLEFLYRIC — Your Music. Your Visual Universe.');

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Show CLEFLYRIC',
        click: () => {
          mainWindow?.show();
          mainWindow?.focus();
        },
      },
      {
        label: 'Toggle Fullscreen',
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            setAppFullscreen(mainWindow, !isWindowFullscreenOrSpanning(mainWindow));
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Visualizer: Ambient',
        click: () => sendShortcut('viz-ambient'),
      },
      {
        label: 'Visualizer: Party',
        click: () => sendShortcut('viz-party'),
      },
      {
        label: 'Visualizer: Lyrics',
        click: () => sendShortcut('viz-lyrics'),
      },
      {
        label: 'Visualizer: 3D Universe',
        click: () => sendShortcut('viz-universe'),
      },
      {
        label: 'Visualizer: Star Mode',
        click: () => sendShortcut('viz-star'),
      },
      { type: 'separator' },
      {
        label: 'Quit CLEFLYRIC',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);

    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
      mainWindow?.show();
      mainWindow?.focus();
    });
  } catch {
    // Tray is optional on platforms without tray support
  }
}

function createMainWindow(): void {
  const buildIconPath = getAssetPath('build', 'icon.png');
  const assetIconPath = getAssetPath('assets', 'icon.png');
  const iconPath = fs.existsSync(buildIconPath) ? buildIconPath : assetIconPath;
  const windowIcon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    useContentSize: true,
    frame: process.platform !== 'win32',
    roundedCorners: process.platform !== 'win32',
    minWidth: 760,
    minHeight: 560,
    backgroundColor: '#05040a',
    show: false,
    title: 'CLEFLYRIC',
    icon: windowIcon,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    trafficLightPosition: process.platform === 'darwin' ? { x: 18, y: 18 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    emitWindowState();
  });

  mainWindow.on('maximize', emitWindowState);
  mainWindow.on('unmaximize', emitWindowState);
  mainWindow.on('enter-full-screen', emitWindowState);
  mainWindow.on('leave-full-screen', emitWindowState);

  mainWindow.on('close', (event) => {
    if (process.platform === 'darwin' && !isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Security: prevent arbitrary navigation or popup windows
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:') {
        void shell.openExternal(url);
      }
    } catch {
      // Ignore
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowedDev = isDev && url.startsWith('http://localhost:5173');
    const allowedProd = !isDev && url.startsWith('file://');
    if (!allowedDev && !allowedProd) {
      event.preventDefault();
    }
  });

  if (isDev) {
    void mainWindow.loadURL('http://localhost:5173');
  } else {
    void mainWindow.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setName('CLEFLYRIC');
    session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
      void desktopCapturer
        .getSources({ types: ['screen'] })
        .then((sources) => {
          callback({ video: sources[0], audio: 'loopback' });
        })
        .catch(() => {
          callback({});
        });
    });
    registerIpcHandlers(() => mainWindow);
    buildAppMenu();
    createMainWindow();
    createTray();
    void launchSpotifyInBackground(() => mainWindow);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      } else {
        mainWindow?.show();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    setYtMusicAppQuitting(true);
    closeSpotifyOnAppExit();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}

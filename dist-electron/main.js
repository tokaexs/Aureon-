"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const handlers_1 = require("./ipc/handlers");
const fullscreen_1 = require("./services/fullscreen");
const spotifyCompanion_1 = require("./services/spotifyCompanion");
const ytmusic_1 = require("./services/ytmusic");
function loadEnvFile() {
    const candidates = [
        node_path_1.default.join(process.cwd(), '.env'),
        node_path_1.default.join(electron_1.app.getAppPath(), '.env'),
    ];
    for (const envPath of candidates) {
        if (!node_fs_1.default.existsSync(envPath))
            continue;
        const lines = node_fs_1.default.readFileSync(envPath, 'utf-8').split(/\r?\n/);
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#'))
                continue;
            const eqIdx = trimmed.indexOf('=');
            if (eqIdx === -1)
                continue;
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
    electron_1.app.commandLine.appendSwitch('disable-features', 'SkiaGraphite,CanvasOopRasterization');
    electron_1.app.commandLine.appendSwitch('use-angle', 'gl');
    electron_1.app.commandLine.appendSwitch('log-level', '3');
}
let mainWindow = null;
let tray = null;
let isQuitting = false;
const isDev = process.env.NODE_ENV === 'development';
function getAssetPath(...segments) {
    if (isDev) {
        return node_path_1.default.join(process.cwd(), ...segments);
    }
    return node_path_1.default.join(electron_1.app.getAppPath(), ...segments);
}
function sendShortcut(action) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('cleflyric:shortcut-action', action);
    }
}
function emitWindowState() {
    (0, fullscreen_1.emitWindowStateTo)(mainWindow);
}
function buildAppMenu() {
    const isMac = process.platform === 'darwin';
    const template = [
        ...(isMac
            ? [
                {
                    label: electron_1.app.name,
                    submenu: [
                        { role: 'about' },
                        { type: 'separator' },
                        {
                            label: 'Settings',
                            accelerator: 'CmdOrCtrl+,',
                            click: () => sendShortcut('open-settings'),
                        },
                        { type: 'separator' },
                        { role: 'hide' },
                        { role: 'hideOthers' },
                        { role: 'unhide' },
                        { type: 'separator' },
                        { role: 'quit' },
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
                            (0, fullscreen_1.setAppFullscreen)(mainWindow, !(0, fullscreen_1.isWindowFullscreenOrSpanning)(mainWindow));
                        }
                    },
                },
                { type: 'separator' },
                { role: 'reload' },
                { role: 'forceReload' },
                ...(isDev ? [{ role: 'toggleDevTools' }] : []),
            ],
        },
        {
            label: 'Window',
            submenu: [
                { role: 'minimize' },
                { role: 'zoom' },
                ...(isMac ? [{ type: 'separator' }, { role: 'front' }] : [{ role: 'close' }]),
            ],
        },
    ];
    const menu = electron_1.Menu.buildFromTemplate(template);
    electron_1.Menu.setApplicationMenu(menu);
}
function createTray() {
    try {
        const iconPath = getAssetPath('assets', 'tray-icon.png');
        let icon = node_fs_1.default.existsSync(iconPath)
            ? electron_1.nativeImage.createFromPath(iconPath)
            : electron_1.nativeImage.createEmpty();
        if (process.platform === 'darwin' && !icon.isEmpty()) {
            icon = icon.resize({ width: 18, height: 18 });
            icon.setTemplateImage(true);
        }
        tray = new electron_1.Tray(icon);
        tray.setToolTip('CLEFLYRIC — Your Music. Your Visual Universe.');
        const contextMenu = electron_1.Menu.buildFromTemplate([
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
                        (0, fullscreen_1.setAppFullscreen)(mainWindow, !(0, fullscreen_1.isWindowFullscreenOrSpanning)(mainWindow));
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
                    electron_1.app.quit();
                },
            },
        ]);
        tray.setContextMenu(contextMenu);
        tray.on('double-click', () => {
            mainWindow?.show();
            mainWindow?.focus();
        });
    }
    catch {
        // Tray is optional on platforms without tray support
    }
}
function createMainWindow() {
    const buildIconPath = getAssetPath('build', 'icon.png');
    const assetIconPath = getAssetPath('assets', 'icon.png');
    const iconPath = node_fs_1.default.existsSync(buildIconPath) ? buildIconPath : assetIconPath;
    const windowIcon = node_fs_1.default.existsSync(iconPath) ? electron_1.nativeImage.createFromPath(iconPath) : undefined;
    mainWindow = new electron_1.BrowserWindow({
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
            preload: node_path_1.default.join(__dirname, 'preload.js'),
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
                void electron_1.shell.openExternal(url);
            }
        }
        catch {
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
    }
    else {
        void mainWindow.loadFile(node_path_1.default.join(electron_1.app.getAppPath(), 'dist', 'index.html'));
    }
}
const gotLock = electron_1.app.requestSingleInstanceLock();
if (!gotLock) {
    electron_1.app.quit();
}
else {
    electron_1.app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized())
                mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
        }
    });
    electron_1.app.whenReady().then(() => {
        electron_1.app.setName('CLEFLYRIC');
        electron_1.session.defaultSession.setDisplayMediaRequestHandler((_request, callback) => {
            void electron_1.desktopCapturer
                .getSources({ types: ['screen'] })
                .then((sources) => {
                callback({ video: sources[0], audio: 'loopback' });
            })
                .catch(() => {
                callback({});
            });
        });
        (0, handlers_1.registerIpcHandlers)(() => mainWindow);
        buildAppMenu();
        createMainWindow();
        createTray();
        void (0, spotifyCompanion_1.launchSpotifyInBackground)(() => mainWindow);
        electron_1.app.on('activate', () => {
            if (electron_1.BrowserWindow.getAllWindows().length === 0) {
                createMainWindow();
            }
            else {
                mainWindow?.show();
            }
        });
    });
    electron_1.app.on('before-quit', () => {
        isQuitting = true;
        (0, ytmusic_1.setYtMusicAppQuitting)(true);
        (0, spotifyCompanion_1.closeSpotifyOnAppExit)();
    });
    electron_1.app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') {
            electron_1.app.quit();
        }
    });
}

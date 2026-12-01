const { app, BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const path = require('path');
const {
  getSupportedVersions,
  detectRunningMinecraftVersion,
  searchRecipes,
} = require('./recipeEngine');

let overlayWindow = null;
let isOverlayVisible = null;

function createOverlayWindow() {
    const { width, height } = screen.getPrimaryDisplay().workAreaSize;

    overlayWindow = new BrowserWindow({
        width,
        height,
        x: 0,
        y: 0,
        transparent: true,
        frame: false,
        resizable: false,
        skipTaskbar: true,
        hasShadow: false,
        alwaysOnTop: true,
        focusable: false,
        webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        },
    });

    // Keep above borderless fullscreen windows on Windows
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    // Start in passive click-through mode
    overlayWindow.setIgnoreMouseEvents(true);

    overlayWindow.loadFile(path.join(__dirname, 'index.html'));
}

function setOverlayActive(active) {
    if (!overlayWindow) return;
    isOverlayVisible = active;

    if (active) {
        overlayWindow.setIgnoreMouseEvents(false);
        overlayWindow.setFocusable(true);
        overlayWindow.show();
        overlayWindow.focus();
    } else {
        overlayWindow.setIgnoreMouseEvents(true);
        overlayWindow.setFocusable(false);
        overlayWindow.blur();
    }

    overlayWindow.webContents.send('overlay:toggle', isOverlayVisible);
}

app.whenReady().then(() => {
    createOverlayWindow();

    const candidates = ['Alt+Shift+R', 'CommandOrControl+Shift+R', 'Alt+G'];
    let activeShortcut = null;

    for (const shortcut of candidates) {
        if (globalShortcut.register(shortcut, () => setOverlayActive(!isOverlayVisible))) {
        activeShortcut = shortcut;
        break;
        }
    }

    if (activeShortcut) {
        console.log(`Registered overlay hotkey: ${activeShortcut}`);
        overlayWindow.webContents.once('did-finish-load', () => {
        overlayWindow.webContents.send('overlay:hotkey', activeShortcut);
        });
    } else {
        console.error('Failed to register any global shortcut.');
    }

    ipcMain.on('overlay:hide', () => {
        setOverlayActive(false);
    });

    ipcMain.handle('recipes:init', () => {
    return {
        detectedVersion: detectRunningMinecraftVersion(),
        versions: getSupportedVersions(),
    };
    });

    ipcMain.handle('recipes:search', (_event, { query, version }) => {
    return searchRecipes(query, version);
    });
});
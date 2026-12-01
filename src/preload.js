const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayAPI', {
    onToggle: (callback) => ipcRenderer.on('overlay:toggle', (_event, isVisible) => callback(isVisible)),
    onHotkey: (callback) => ipcRenderer.on('overlay:hotkey', (_event, hotkey) => callback(hotkey)),
    hideOverlay: () => ipcRenderer.send('overlay:hide'),
});
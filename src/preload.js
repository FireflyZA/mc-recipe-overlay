const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayAPI', {
    onToggle: (callback) => ipcRenderer.on('overlay:toggle', (_event, isVisible) => callback(isVisible)),
    onHotkey: (callback) => ipcRenderer.on('overlay:hotkey', (_event, hotkey) => callback(hotkey)),
    hideOverlay: () => ipcRenderer.send('overlay:hide'),
    initRecipes: () => ipcRenderer.invoke('recipes:init'),
    searchRecipes: (query, version) => ipcRenderer.invoke('recipes:search', { query, version }),
});
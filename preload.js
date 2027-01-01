const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  translateText: (data) => ipcRenderer.invoke('translate-text', data),
  cancelTranslation: () => ipcRenderer.send('cancel-translation'),
  onTranslationChunk: (callback) => ipcRenderer.on('translation-chunk', (event, chunk) => callback(chunk)),
  onTranslateShortcut: (callback) => ipcRenderer.on('translate-shortcut', (event, data) => callback(data)),
  rendererReady: () => ipcRenderer.send('renderer-ready'),
  onFocusInput: (callback) => ipcRenderer.on('focus-input', callback),
  onDoubleCopyChanged: (callback) => ipcRenderer.on('double-copy-changed', (event, enabled) => callback(enabled)),
  onSettingsClosed: (callback) => ipcRenderer.on('settings-closed', callback),
  openSettings: () => ipcRenderer.invoke('open-settings')
});
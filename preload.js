const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('notahApi', {
  getJson: (url) => ipcRenderer.invoke('http-get-json', url),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  openInVlc: (url) => ipcRenderer.invoke('open-in-vlc', url)
});

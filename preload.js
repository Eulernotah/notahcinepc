const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('notahApi', {
  getJson: (url) => ipcRenderer.invoke('http-get-json', url),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  openInVlc: (url) => ipcRenderer.invoke('open-in-vlc', url),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  checkUpdate: () => ipcRenderer.invoke('check-update'),
  downloadAndInstallUpdate: (url, name) => ipcRenderer.invoke('download-and-install-update', url, name),
  onUpdateProgress: (cb) => {
    ipcRenderer.removeAllListeners('update-progress');
    ipcRenderer.on('update-progress', (_ev, prog) => cb?.(prog));
  }
});

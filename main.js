const { app, BrowserWindow, ipcMain, Menu, clipboard } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');

let mainWindow = null;

function createWindow() {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 760,
    minWidth: 960,
    minHeight: 600,
    title: 'NOTAH CINE TV',
    backgroundColor: '#0B0D14',
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Faz chamadas HTTP/HTTPS pelo processo principal (sem bloqueio de CORS)
ipcMain.handle('http-get-json', async (_event, url) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'NotahCineTV-PC/1.0',
        'Accept': 'application/json, text/plain, */*'
      },
      signal: controller.signal
    });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, error: err?.message || 'Erro de conexão' };
  } finally {
    clearTimeout(timeout);
  }
});

// Alterna tela cheia da janela
ipcMain.handle('toggle-fullscreen', () => {
  if (!mainWindow) return false;
  const next = !mainWindow.isFullScreen();
  mainWindow.setFullScreen(next);
  return next;
});

// Abre stream no VLC instalado no Windows (plano B para MKV/AC3)
ipcMain.handle('open-in-vlc', (_event, streamUrl) => {
  const candidates = [
    'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe',
    'C:\\Program Files (x86)\\VideoLAN\\VLC\\vlc.exe'
  ];
  const vlcPath = candidates.find((p) => fs.existsSync(p));
  if (vlcPath) {
    try {
      const child = spawn(vlcPath, [streamUrl], { detached: true, stdio: 'ignore' });
      child.unref();
      return { ok: true, launched: true };
    } catch (e) {
      clipboard.writeText(streamUrl);
      return { ok: false, copied: true, message: 'Não foi possível abrir o VLC. Link copiado!' };
    }
  }
  clipboard.writeText(streamUrl);
  return { ok: false, copied: true, message: 'VLC não encontrado. Link do vídeo copiado para a área de transferência!' };
});

const { app, BrowserWindow, ipcMain, Menu, clipboard, shell } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const fs = require('fs');
const https = require('https');

const GITHUB_RELEASES_API = 'https://api.github.com/repos/Eulernotah/notahcinepc/releases/latest';

function parseVersionParts(v) {
  return String(v || '')
    .replace(/^v/i, '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => parseInt(n, 10) || 0);
}

function isNewerVersion(remoteVer, localVer) {
  const a = parseVersionParts(remoteVer);
  const b = parseVersionParts(localVer);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

function downloadFileWithRedirect(url, destPath, onProgress, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    if (redirectsLeft <= 0) return reject(new Error('Muitos redirecionamentos'));
    const req = https.get(url, { headers: { 'User-Agent': 'NotahCineTV-PC-Updater' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return downloadFileWithRedirect(res.headers.location, destPath, onProgress, redirectsLeft - 1)
          .then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
      let received = 0;
      const file = fs.createWriteStream(destPath);
      res.on('data', (chunk) => {
        received += chunk.length;
        if (onProgress) onProgress({ received, total, pct: total > 0 ? Math.round((received / total) * 100) : 0 });
      });
      res.pipe(file);
      file.on('finish', () => file.close(() => resolve(destPath)));
      file.on('error', (err) => { fs.unlink(destPath, () => {}); reject(err); });
    });
    req.on('error', reject);
  });
}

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

// Versão atual instalada
ipcMain.handle('get-app-version', () => app.getVersion());

// Verifica atualização mais recente no GitHub Releases
ipcMain.handle('check-update', async () => {
  const currentVersion = app.getVersion();
  try {
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: { 'User-Agent': 'NotahCineTV-PC-Updater', 'Accept': 'application/vnd.github+json' }
    });
    if (!res.ok) return { ok: false, currentVersion, error: `HTTP ${res.status}` };
    const release = await res.json();
    const latestTag = String(release.tag_name || '').trim();
    const assets = Array.isArray(release.assets) ? release.assets : [];
    const exeAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.exe'));
    const hasUpdate = Boolean(exeAsset && isNewerVersion(latestTag, currentVersion));
    return {
      ok: true,
      hasUpdate,
      currentVersion,
      latestVersion: latestTag.replace(/^v/i, '') || currentVersion,
      downloadUrl: exeAsset ? exeAsset.browser_download_url : null,
      assetName: exeAsset ? exeAsset.name : null,
      notes: release.body || ''
    };
  } catch (err) {
    return { ok: false, currentVersion, error: err?.message || 'Erro ao verificar atualização' };
  }
});

// Baixa o instalador .exe e abre para atualizar automaticamente
ipcMain.handle('download-and-install-update', async (event, downloadUrl, assetName) => {
  try {
    const safeName = String(assetName || 'NOTAH-CINE-TV-Update.exe').replace(/[^a-zA-Z0-9._-]/g, '_');
    const destPath = path.join(app.getPath('temp'), safeName);
    await downloadFileWithRedirect(downloadUrl, destPath, (prog) => {
      try { event.sender.send('update-progress', prog); } catch {}
    });
    const openErr = await shell.openPath(destPath);
    if (openErr) return { ok: false, error: openErr };
    setTimeout(() => app.quit(), 1200);
    return { ok: true, path: destPath };
  } catch (err) {
    return { ok: false, error: err?.message || 'Falha ao baixar atualização' };
  }
});

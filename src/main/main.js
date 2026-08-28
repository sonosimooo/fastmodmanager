const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const https = require('https');
const http = require('http');
const Modrinth = require('../api/modrinth');
const { analyzeModpack } = require('../lib/modpack-validate');
let CurseForge;
try { CurseForge = require('../api/curseforge'); } catch (e) { CurseForge = null; }
const { spawn } = require('child_process');

function configFilePath() {
  try {
    // prefer userData (writable) when available (works in packaged apps)
    const userData = app && app.getPath ? app.getPath('userData') : null;
    if (userData) return path.join(userData, 'config.json');
  } catch (e) {}
  return path.join(__dirname, '..', '..', 'config.json');
}
const DEFAULT_CONFIG = {
  setupComplete: false,
  minecraftNick: '',
  minecraftModsPath: '',
  theme: 'light',
  modpacks: [],
  minecraftHome: '',
  launcherPath: ''
};

function loadConfig() {
  try {
    const cfgPath = configFilePath();
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    return { ...DEFAULT_CONFIG, ...raw };
  } catch (e) {
    return { ...DEFAULT_CONFIG };
  }
}

function detectDefaultModsFolder() {
  const home = os.homedir();
  const candidates = [];
  const platform = process.platform;
  if (platform === 'win32') {
    const appdata = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    candidates.push(path.join(appdata, '.minecraft', 'mods'));
  } else if (platform === 'darwin') {
    candidates.push(path.join(home, 'Library', 'Application Support', 'minecraft', 'mods'));
  } else {
    
    candidates.push(path.join(home, '.minecraft', 'mods'));
    candidates.push(path.join(home, '.var', 'app', 'com.mojang.Minecraft', 'data', 'Minecraft', 'mods'));
    candidates.push(path.join(home, '.local', 'share', 'minecraft', 'mods'));
  }

  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c; } catch (e) {}
  }

  
  return candidates.length ? candidates[0] : null;
}

function saveConfig(cfg) {
  try {
    const cfgPath = configFilePath();
    fs.mkdirSync(path.dirname(cfgPath), { recursive: true });
    fs.writeFileSync(cfgPath, JSON.stringify({ ...DEFAULT_CONFIG, ...cfg }, null, 2));
  } catch (e) {
    appendLog('saveConfig failed: ' + (e && e.message));
    throw e;
  }
}

function downloadFileWithRedirects(url, dest, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const visit = (currentUrl, redirectsLeft) => {
      const client = currentUrl.startsWith('https:') ? https : http;
      const req = client.get(currentUrl, (res) => {
        const status = res.statusCode || 0;

        if ([301, 302, 303, 307, 308].includes(status)) {
          const location = res.headers.location;
          if (!location) {
            res.resume();
            return reject(new Error('Redirect without Location for ' + currentUrl));
          }
          if (redirectsLeft <= 0) {
            res.resume();
            return reject(new Error('Too many redirects while downloading ' + currentUrl));
          }
          res.resume();
          return visit(new URL(location, currentUrl).toString(), redirectsLeft - 1);
        }

        if (status >= 400) {
          res.resume();
          return reject(new Error('Failed to download ' + currentUrl + ' (' + status + ')'));
        }

        const file = fs.createWriteStream(dest, { flags: 'w' });
        res.pipe(file);
        file.on('finish', () => file.close(resolve));
        file.on('error', (err) => {
          try { fs.unlinkSync(dest); } catch (e) {}
          reject(err);
        });
      });

      req.on('error', (err) => {
        try { fs.unlinkSync(dest); } catch (e) {}
        reject(err);
      });
    };

    visit(url, maxRedirects);
  });
}

function isLikelyVersionProfileName(value) {
  if (!value || typeof value !== 'string') return true;
  const normalized = value.trim();
  if (!normalized) return true;

  return /^(?:fabric|forge|quilt|neoforge|vanilla|optifine|paper|purpur|spigot|bukkit)[\w.-]*\d.*$/i.test(normalized)
    || /^\d+\.\d+(?:\.\d+)?(?:[-._][A-Za-z0-9.-]+)?$/.test(normalized)
    || /^(?:[A-Za-z]+-)?\d+\.\d+\.\d+(?:[-._][A-Za-z0-9.-]+)?$/.test(normalized);
}

function tryReadNickFromJson(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const data = JSON.parse(raw);

    if (data && typeof data === 'object') {
      const accounts = data.accounts || {};
      for (const key of Object.keys(accounts)) {
        const acc = accounts[key];
        const candidate = (acc && (acc.minecraftProfile && acc.minecraftProfile.name)) || (acc && acc.name) || (acc && acc.username);
        if (candidate && !isLikelyVersionProfileName(candidate)) return candidate;
      }

      const profiles = data.profiles || {};
      for (const key of Object.keys(profiles)) {
        const profile = profiles[key];
        const candidate = profile && profile.name;
        if (candidate && !isLikelyVersionProfileName(candidate) && candidate.trim() !== key) return candidate;
      }

      const direct = data.minecraftProfile && data.minecraftProfile.name;
      if (direct && !isLikelyVersionProfileName(direct)) return direct;
    }
  } catch (e) {
    
  }

  return null;
}

function detectMinecraftPlayerName() {
  const home = os.homedir();
  const candidates = [
    path.join(home, '.minecraft', 'launcher_accounts.json'),
    path.join(home, '.minecraft', 'launcher_profiles.json'),
    path.join(home, '.var', 'app', 'com.mojang.Minecraft', 'data', 'Minecraft', 'launcher_accounts.json'),
    path.join(home, '.var', 'app', 'com.mojang.Minecraft', 'data', 'Minecraft', 'launcher_profiles.json')
  ];

  for (const candidate of candidates) {
    const found = tryReadNickFromJson(candidate);
    if (found) return found;
  }

  return 'Giocatore';
}

let mainWindow;


const LOG_DIR = path.join(os.homedir(), '.config', 'ModManager');
const LOG_FILE = path.join(LOG_DIR, 'launcher.log');
function appendLog(msg){
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    const line = `[${new Date().toISOString()}] ${msg}\n`;
    fs.appendFileSync(LOG_FILE, line, 'utf8');
  } catch (e) {
    
  }
}


function createWindow() {
  try {
    const win = new BrowserWindow({
      width: 1100,
      height: 760,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    mainWindow = win;
    const indexFile = path.join(__dirname, '..', 'renderer', 'index.html');
    try {
      win.loadFile(indexFile);
    } catch (e) {
      appendLog('createWindow: loadFile failed: ' + (e && e.message));
      win.loadURL('about:blank');
    }
    win.on('closed', () => { mainWindow = null; });
    win.webContents.on('did-finish-load', () => appendLog('webContents did-finish-load'));
    win.webContents.on('dom-ready', () => appendLog('webContents dom-ready'));
    win.webContents.on('crashed', () => appendLog('webContents crashed'));
  } catch (e) {
    appendLog('createWindow exception: ' + (e && e.stack ? e.stack : e));
  }
}

app.whenReady().then(() => {
  appendLog('app.whenReady');
  createWindow();
  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => appendLog('app will-quit'));

ipcMain.handle('search-modrinth', async (event, query, options = {}) => {
  return Modrinth.search(query, options);
});

ipcMain.handle('get-minecraft-versions', async () => {
  return Modrinth.getMinecraftVersions();
});

ipcMain.handle('check-updates', async () => {
  try {
    const versions = await Modrinth.getMinecraftVersions();
    return { ok: true, versions };
  } catch (e) {
    return { ok: false, message: e.message };
  }
});

ipcMain.handle('trigger-app-update-check', async () => {
  appendLog('trigger-app-update-check called but update manager is disabled');
  return { ok: false, message: 'update manager disabled' };
});

ipcMain.handle('search-curseforge', async (event, query) => {
  try {
    const cfg = loadConfig();
    const apiKey = cfg.curseforgeApiKey || '';
    if (!CurseForge) throw new Error('CurseForge module not available');
    const results = await CurseForge.search(query, apiKey, { limit: 20 });
    return results;
  } catch (e) {
    return { ok: false, message: e.message };
  }
});

ipcMain.handle('get-project-versions', async (event, projectId) => {
  return Modrinth.getVersions(projectId);
});

ipcMain.handle('download-urls', async (event, urls) => {
  const cfg = loadConfig();
  const modsPath = cfg.minecraftModsPath || (await chooseModsFolder());
  if (!modsPath) return { ok: false, message: 'mods path not set' };
  try {
    fs.mkdirSync(modsPath, { recursive: true });
    fs.readdirSync(modsPath).forEach(file => {
      const p = path.join(modsPath, file);
      try { fs.unlinkSync(p); } catch (e) {}
    });

    const list = Array.isArray(urls) ? urls : [];
    for (let i = 0; i < list.length; i++) {
      const u = list[i];
      const parsed = new URL(u);
      const filename = path.basename(parsed.pathname) || `mod-${Date.now()}-${i}.jar`;
      const dest = path.join(modsPath, filename);

      const maxRetries = 3;
      let attempt = 0;
      let lastErr = null;
      while (attempt < maxRetries) {
        try {
          await new Promise((resolve, reject) => {
            const visit = (currentUrl, redirectsLeft) => {
              const client = currentUrl.startsWith('https:') ? https : http;
              const req = client.get(currentUrl, (res) => {
                const status = res.statusCode || 0;
                if ([301, 302, 303, 307, 308].includes(status)) {
                  const location = res.headers.location;
                  if (!location || redirectsLeft <= 0) {
                    res.resume();
                    return reject(new Error('Redirect failed for ' + currentUrl));
                  }
                  res.resume();
                  return visit(new URL(location, currentUrl).toString(), redirectsLeft - 1);
                }

                if (status >= 400) {
                  res.resume();
                  return reject(new Error('Failed to download ' + currentUrl + ' (' + status + ')'));
                }

                const total = parseInt(res.headers['content-length'] || '0', 10);
                let received = 0;
                const file = fs.createWriteStream(dest, { flags: 'w' });

                res.on('data', (chunk) => {
                  received += chunk.length;
                  const pct = total ? Math.round((received / total) * 100) : null;
                  if (mainWindow && mainWindow.webContents) {
                    mainWindow.webContents.send('download-progress', { index: i, url: u, filename, received, total, pct, attempt });
                  }
                });

                res.pipe(file);
                file.on('finish', () => file.close(resolve));
                file.on('error', err => { try { fs.unlinkSync(dest); } catch(e){}; reject(err); });
              });

              req.on('error', (err) => reject(err));
            };
            visit(u, 5);
          });
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          attempt++;
          const backoff = 500 * attempt;
          await new Promise(r => setTimeout(r, backoff));
        }
      }

      if (lastErr) throw lastErr;
    }

    if (mainWindow && mainWindow.webContents) mainWindow.webContents.send('download-complete', { ok: true });
    return { ok: true };
  } catch (e) {
    if (mainWindow && mainWindow.webContents) mainWindow.webContents.send('download-complete', { ok: false, message: e.message });
    return { ok: false, message: e.message };
  }
});

ipcMain.handle('install-modpack', async (event, modpack) => {
  const cfg = loadConfig();
  const modsPath = cfg.minecraftModsPath || (await chooseModsFolder());
  if (!modsPath) return { ok: false, message: 'mods path not set' };

  try {
    fs.mkdirSync(modsPath, { recursive: true });
    fs.readdirSync(modsPath).forEach(file => {
      const p = path.join(modsPath, file);
      try { fs.unlinkSync(p); } catch (e) {}
    });

    const selectedMods = modpack && Array.isArray(modpack.mods) ? modpack.mods : [];
    for (const item of selectedMods) {
      const fileUrl = item.fileUrl || item.downloadUrl || null;
      const baseName = String(item.fileName || '').trim();
      const fallbackName = fileUrl ? path.basename(new URL(fileUrl).pathname) : `${(item.title || 'mod').replace(/[^a-z0-9._-]/gi, '_')}.jar`;
      const filename = baseName || fallbackName || `${Date.now()}-${Math.random().toString(16).slice(2)}.jar`;
      const dest = path.join(modsPath, filename);

      if (item.type === 'modrinth' && fileUrl) {
        await downloadFileWithRedirects(fileUrl, dest);
      }

      if (item.type === 'manual' && item.filePath) {
        fs.copyFileSync(item.filePath, dest);
      }
    }

    return { ok: true };
  } catch (e) {
    return { ok: false, message: e.message };
  }
});

ipcMain.handle('get-app-version', async () => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
    return pkg.version || 'unknown';
  } catch (e) {
    return 'unknown';
  }
});

ipcMain.handle('get-config', async () => {
  const cfg = loadConfig();
  try {
    if (!cfg.minecraftModsPath) {
      const detected = detectDefaultModsFolder();
      if (detected) cfg.minecraftModsPath = detected;
    }
    
    if (!cfg.updateRepo) {
      try {
        const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
        const r = pkg.repository || pkg.repo || null;
        let repo = null;
        if (r) {
          if (typeof r === 'string') repo = r.replace(/^.*github.com\//i, '').replace(/\.git$/, '');
          else if (r.url) repo = r.url.replace(/^.*github.com\//i, '').replace(/\.git$/, '');
        }
        if (repo) {
          cfg.updateRepo = repo;
          try { saveConfig(cfg); appendLog('get-config: set updateRepo=' + repo); } catch (e) {}
        }
      } catch (e) { appendLog('get-config: read package.json failed: ' + (e && e.message)); }
    }
  } catch (e) {}
  return cfg;
});

ipcMain.handle('export-modpack', async (event, modpack) => {
  if (!modpack) return { ok: false, message: 'no modpack' };
  const defaultName = (modpack.name || 'modpack').replace(/[^a-z0-9-_\.]/gi, '_') + '.json';
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Esporta modpack',
    defaultPath: defaultName,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });

  if (res.canceled || !res.filePath) return { ok: false, message: 'cancelled' };

  try {
    fs.writeFileSync(res.filePath, JSON.stringify(modpack, null, 2), 'utf8');
    return { ok: true, path: res.filePath };
  } catch (e) {
    return { ok: false, message: e.message };
  }
});

ipcMain.handle('import-modpack', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Importa modpack',
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (res.canceled || !res.filePaths || res.filePaths.length === 0) return { ok: false, message: 'cancelled' };
  try {
    const raw = fs.readFileSync(res.filePaths[0], 'utf8');
    const parsed = JSON.parse(raw);
    return { ok: true, modpack: parsed };
  } catch (e) {
    return { ok: false, message: e.message };
  }
});

ipcMain.handle('backup-pack', async () => {
  const cfg = loadConfig();
  const modsPath = cfg.minecraftModsPath;
  if (!modsPath) return { ok: false, message: 'mods path not set' };
  const res = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'], title: 'Scegli cartella di destinazione backup' });
  if (res.canceled || !res.filePaths || !res.filePaths[0]) return { ok: false, message: 'cancelled' };
  const dstRoot = res.filePaths[0];
  const name = `modpack-backup-${Date.now()}`;
  const dst = path.join(dstRoot, name);
  try {
    fs.mkdirSync(dst, { recursive: true });
    fs.readdirSync(modsPath).forEach(file => {
      const src = path.join(modsPath, file);
      const dest = path.join(dst, file);
      try { fs.copyFileSync(src, dest); } catch (e) {}
    });
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e.message };
  }
});

ipcMain.handle('set-config', async (event, cfg) => {
  saveConfig(cfg);
  return { ok: true };
});

ipcMain.handle('analyze-pack-health', async (event, pack) => {
  const cfg = loadConfig();
  const modsPath = cfg.minecraftModsPath || (await chooseModsFolder());
  if (!modsPath) return { ok: false, message: 'mods path not set' };

  try {
    const result = analyzeModpack(pack, modsPath);
    return { ok: true, ...result };
  } catch (e) {
    return { ok: false, message: e.message };
  }
});

ipcMain.handle('choose-mods-folder', async () => {
  return chooseModsFolder();
});

ipcMain.handle('read-minecraft-user', async () => {
  return detectMinecraftPlayerName();
});

ipcMain.handle('restart-app', async () => {
  app.relaunch();
  app.exit();
  return { ok: true };
});

async function chooseModsFolder() {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const cfg = loadConfig();
  cfg.minecraftModsPath = res.filePaths[0];
  saveConfig(cfg);
  return cfg.minecraftModsPath;
}

async function checkForAppUpdate() {
  appendLog('checkForAppUpdate: disabled by user request');
  return;
}

ipcMain.handle('open-external', async (event, url) => {
  try { await shell.openExternal(url); return { ok: true }; } catch (e) { return { ok: false, message: e.message }; }
});

ipcMain.on('renderer-log', (event, msg) => {
  try { appendLog('renderer: ' + String(msg)); } catch (e) {}
});

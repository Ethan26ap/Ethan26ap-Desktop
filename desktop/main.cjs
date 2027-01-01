const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('node:path');
const fs = require('node:fs');
const net = require('node:net');
const { pathToFileURL } = require('node:url');

// The port must never change: saved logins and offline data belong to this exact address.
const PORT = 47615;
const ORIGIN = `http://localhost:${PORT}`;
let win = null;

const settingsDir = () => app.getPath('userData');

function loadSettings() {
  const envPath = path.join(settingsDir(), '.env');
  if (!fs.existsSync(envPath)) {
    fs.mkdirSync(settingsDir(), { recursive: true });
    fs.writeFileSync(envPath, [
      '# Optional. Remove the # and add your own keys, then restart UG Online Produce Store.',
      '# GEMINI_API_KEY=',
      '# GOOGLE_MAPS_API_KEY=',
      '# GitHub repository to take updates from, as owner/name (only if this installer was not built by GitHub).',
      '# UPDATE_REPO=',
      '',
    ].join('\r\n'));
  }
  require('dotenv').config({ path: envPath });
}

const portIsFree = () => new Promise((resolve) => {
  const probe = net.createServer()
    .once('error', () => resolve(false))
    .once('listening', () => probe.close(() => resolve(true)))
    .listen(PORT, '127.0.0.1');
});

async function startServer() {
  if (!(await portIsFree())) throw new Error(`Another program is using port ${PORT}. Close it and try again.`);
  Object.assign(process.env, { NODE_ENV: 'production', PORT: String(PORT), HOST: '127.0.0.1', DIST_DIR: path.join(__dirname, '..', 'dist') });
  await import(pathToFileURL(path.join(__dirname, 'server.mjs')).href);
  for (let i = 0; i < 50; i += 1) {
    try { if ((await fetch(`${ORIGIN}/api/health`)).ok) return; } catch { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('The local app server did not start.');
}

function checkForUpdates() {
  if (!app.isPackaged) return;
  const repo = (process.env.UPDATE_REPO || '').trim();
  if (/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    const [owner, name] = repo.split('/');
    autoUpdater.setFeedURL({ provider: 'github', owner, repo: name });
  } else if (!fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) {
    return;
  }
  autoUpdater.checkForUpdates().catch(() => { /* offline: try again later */ });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600,
    backgroundColor: '#FAFBF9', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  const isAuthHost = (host) =>
    host === 'accounts.google.com' ||
    host.endsWith('.google.com') ||
    host.endsWith('.firebaseapp.com') ||
    host.endsWith('.web.app');

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('about:')) return { action: 'allow' };
    let host = '';
    try { host = new URL(url).hostname; } catch { return { action: 'deny' }; }
    // Firebase/Google sign-in popups stay inside the app; other links (including /api/google-auth-bridge) open in the system browser.
    if (isAuthHost(host)) return { action: 'allow' };
    if (/^(https:|mailto:|tel:)/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(`${ORIGIN}/`) || url.startsWith('about:')) return;
    try {
      const host = new URL(url).hostname;
      if (isAuthHost(host)) return;
    } catch { /* block invalid URLs */ }
    event.preventDefault();
  });
  win.loadURL(ORIGIN);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
  app.whenReady().then(async () => {
    try {
      loadSettings();
      await startServer();
    } catch (err) {
      dialog.showErrorBox('UG Online Produce Store could not start', String(err.message || err));
      app.quit();
      return;
    }
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'UG Online Produce Store', submenu: [
        { label: 'Check for updates', click: checkForUpdates },
        { label: 'Open settings folder', click: () => shell.openPath(settingsDir()) },
        { type: 'separator' }, { role: 'quit' },
      ] },
      { role: 'editMenu' },
      { role: 'viewMenu' },
    ]));
    createWindow();
    checkForUpdates();
    setInterval(checkForUpdates, 60 * 60 * 1000);
  });
  app.on('window-all-closed', () => app.quit());
}

/* Dawai Dost laptop app.
   Starts the Dawai Dost server inside the app (on this computer only) and opens it in a window.
   Closing the window keeps it in the tray, so medicine reminders still pop up.

   AI: by default it talks to Ollama on this laptop (http://localhost:11434/v1, model gemma3:4b).
   To change that, use "AI settings" inside the app, or create the file shown under
   Tray menu > "Open AI config file" (same keys as .env.example). */
'use strict';
const {app, BrowserWindow, Tray, Menu, nativeImage, shell, ipcMain, dialog} = require('electron');
const path = require('path');
const fs = require('fs');

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win = null, tray = null, quitting = false, baseUrl = '';
const envFile = () => path.join(app.getPath('userData'), 'dawai-dost.env');

function ensureEnvFile() {
  const f = envFile();
  if (!fs.existsSync(f)) {
    fs.mkdirSync(path.dirname(f), {recursive: true});
    fs.writeFileSync(f, [
      '# Dawai Dost AI settings for this laptop. Restart the app after editing.',
      '# Local AI with Ollama (default):',
      'AI_PROVIDER=openai',
      'AI_BASE_URL=http://localhost:11434/v1',
      'AI_MODEL=gemma3:4b',
      '# LM Studio instead:  AI_BASE_URL=http://localhost:1234/v1  and AI_MODEL=<model name shown in LM Studio>',
      '# Gemini instead:     AI_PROVIDER=gemini   GEMINI_API_KEY=...',
      '# Claude instead:     AI_PROVIDER=anthropic   ANTHROPIC_API_KEY=...',
      ''
    ].join('\n'));
  }
  return f;
}

function listenOn(server, port) {
  return new Promise((ok, bad) => {
    const srv = server.createServer();
    srv.once('error', bad);
    srv.listen(port, '127.0.0.1', () => ok(srv));
  });
}

async function startServer() {
  process.env.DAWAI_ENV_FILE = ensureEnvFile();
  const server = require(path.join(__dirname, 'app', 'server', 'server.js'));
  // A fixed port matters: saved lists live in browser storage, which is tied to the address.
  const PORT = 47821;
  let srv;
  try { srv = await listenOn(server, PORT); }
  catch (e) { srv = await listenOn(server, 0); console.warn('Port ' + PORT + ' busy; saved lists may not show this time.'); }
  baseUrl = 'http://127.0.0.1:' + srv.address().port + '/';
}

function iconPath() { return path.join(__dirname, 'app', 'www', 'icons', 'icon-192.png'); }

function createWindow() {
  win = new BrowserWindow({
    width: 520, height: 900, minWidth: 360, title: 'Dawai Dost Care', icon: iconPath(), autoHideMenuBar: true,
    backgroundColor: '#F6F7F5', webPreferences: {contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.js')}
  });
  win.loadURL(baseUrl);
  win.webContents.on('did-finish-load', () => { if (pendingUrl) { const u = pendingUrl; pendingUrl = null; setTimeout(() => handleUrl(u), 1500); } });
  win.webContents.setWindowOpenHandler(({url}) => { if (/^https?:/.test(url)) shell.openExternal(url); return {action: 'deny'}; });
  win.on('close', (e) => { if (!quitting && tray) { e.preventDefault(); win.hide(); } });
}

function show() { if (!win) createWindow(); win.show(); win.focus(); }

function createTray() {
  try {
    tray = new Tray(nativeImage.createFromPath(iconPath()).resize({width: 18, height: 18}));
    tray.setToolTip('Dawai Dost Care: reminders stay on while this runs');
    tray.setContextMenu(Menu.buildFromTemplate([
      {label: 'Open Dawai Dost Care', click: show},
      {label: 'Open AI config file', click: () => shell.openPath(ensureEnvFile())},
      {type: 'separator'},
      {label: 'Quit (reminders stop)', click: () => { quitting = true; app.quit(); }}
    ]));
    tray.on('click', show);
  } catch (e) { tray = null; }
}

/* Patient backup files (locked with each patient's recovery code; this computer cannot read them).
   The facility chooses the folder: this PC, an external backup disk, a network drive or a cloud-synced folder. */
const careSettingsFile = () => path.join(app.getPath('userData'), 'care-settings.json');
function careSettings() { try { return JSON.parse(fs.readFileSync(careSettingsFile(), 'utf8')); } catch (e) { return {}; } }
function setCareSettings(o) { fs.mkdirSync(path.dirname(careSettingsFile()), {recursive: true}); fs.writeFileSync(careSettingsFile(), JSON.stringify(o, null, 2)); }
const KEEP_PER_PATIENT = 5;
const safe = (s) => String(s || 'patient').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().slice(0, 40) || 'patient';
function writeBackup(dir, b) {
  if (!b || typeof b.blob !== 'string' || !b.blob.startsWith('DDB1.') || b.blob.length > 2e6) throw new Error('Not a locked backup');
  const id = String(b.patientUid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8) + '-' + String(b.personId || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
  const at = Number(b.at) || Date.now();
  const stamp = new Date(at).toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const prefix = safe(b.patient) + ' ' + id + ' ';
  const file = path.join(dir, prefix + stamp + '.ddbackup');
  fs.mkdirSync(dir, {recursive: true});
  fs.writeFileSync(file, JSON.stringify({app: 'dawai-care-backup', v: 1, patient: b.patient || '', patientUid: b.patientUid || '', personId: b.personId || '', org: b.org || '', at, blob: b.blob}, null, 1));
  // keep the newest few per patient
  const mine = fs.readdirSync(dir).filter((n) => n.startsWith(prefix) && n.endsWith('.ddbackup')).sort().reverse();
  for (const old of mine.slice(KEEP_PER_PATIENT)) { try { fs.unlinkSync(path.join(dir, old)); } catch (e) { /* in use */ } }
  return file;
}
ipcMain.handle('bk:get-folder', () => careSettings().backupDir || '');
ipcMain.handle('bk:choose-folder', async () => {
  const r = await dialog.showOpenDialog(win, {title: 'Folder for patient backups', properties: ['openDirectory', 'createDirectory']});
  if (r.canceled || !r.filePaths[0]) return '';
  const dir = path.join(r.filePaths[0], 'Dawai Dost Care backups');
  fs.mkdirSync(dir, {recursive: true});
  setCareSettings(Object.assign(careSettings(), {backupDir: dir}));
  return dir;
});
ipcMain.handle('bk:open-folder', () => { const d = careSettings().backupDir; if (d) shell.openPath(d); });
ipcMain.handle('bk:save', (e, b) => { const d = careSettings().backupDir; return d ? path.basename(writeBackup(d, b)) : ''; });
ipcMain.handle('bk:copy-all', (e, list) => { const d = careSettings().backupDir; if (!d) return 0; let n = 0; for (const b of list || []) { try { writeBackup(d, b); n++; } catch (err) { /* skip bad one */ } } return n; });
ipcMain.handle('bk:list', () => {
  const d = careSettings().backupDir; if (!d || !fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((n) => n.endsWith('.ddbackup')).slice(-500).map((n) => {
    try { const o = JSON.parse(fs.readFileSync(path.join(d, n), 'utf8')); return {file: n, patient: o.patient, at: o.at, blob: o.blob}; } catch (e) { return null; }
  }).filter(Boolean);
});

/* Google sign-in: the helper web page sends the browser back to com.dawaidost.care://auth?...#id_token=...
   Windows starts a second copy of the app with that link; we pass it to the open window. */
const SCHEME = 'com.dawaidost.care';
if (process.defaultApp && process.argv.length >= 2) app.setAsDefaultProtocolClient(SCHEME, process.execPath, [path.resolve(process.argv[1])]);
else app.setAsDefaultProtocolClient(SCHEME);
let pendingUrl = process.argv.find((a) => a.startsWith(SCHEME + '://')) || null;
function handleUrl(url) {
  if (!url || !url.startsWith(SCHEME + '://')) return;
  if (!win || win.webContents.isLoading()) { pendingUrl = url; return; }
  show();
  win.webContents.executeJavaScript('window.DDAuthReturn && window.DDAuthReturn(' + JSON.stringify(url) + ')').catch(() => {});
}
app.on('second-instance', (e, argv) => { show(); handleUrl(argv.find((a) => a.startsWith(SCHEME + '://'))); });
app.on('open-url', (e, url) => { e.preventDefault(); handleUrl(url); });
app.on('before-quit', () => { quitting = true; });
app.whenReady().then(async () => {
  if (process.platform === 'win32') app.setAppUserModelId('com.dawaidost.care.desktop');
  await startServer();
  createTray();
  createWindow();
  app.on('activate', show);
});
app.on('window-all-closed', () => { if (!tray) app.quit(); });

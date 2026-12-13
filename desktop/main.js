/* Dawai Dost laptop app.
   Starts the Dawai Dost server inside the app (on this computer only) and opens it in a window.
   Closing the window keeps it in the tray, so medicine reminders still pop up.

   AI: by default it talks to Ollama on this laptop (http://localhost:11434/v1, model gemma3:4b).
   To change that, use "AI settings" inside the app, or create the file shown under
   Tray menu > "Open AI config file" (same keys as .env.example). */
'use strict';
const {app, BrowserWindow, Tray, Menu, nativeImage, shell} = require('electron');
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
    backgroundColor: '#F6F7F5', webPreferences: {contextIsolation: true, sandbox: true}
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

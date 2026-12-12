const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');

let mainWindow;
const quoteCache = new Map();

function sendUpdateEvent(type, data = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('capitaly:update-event', { type, ...data });
  }
}

function configureUpdater() {
  autoUpdater.channel = 'capitaly';
  autoUpdater.allowPrerelease = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('download-progress', progress => sendUpdateEvent('progress', { percent: Math.round(progress.percent) }));
  autoUpdater.on('update-downloaded', info => sendUpdateEvent('downloaded', { version: info.version }));
  autoUpdater.on('error', error => sendUpdateEvent('error', { message: error.message }));

  ipcMain.handle('capitaly:version', () => app.getVersion());
  ipcMain.handle('capitaly:check-updates', async () => {
    if (!app.isPackaged) return { status: 'development' };
    try {
      const result = await autoUpdater.checkForUpdates();
      return result?.isUpdateAvailable
        ? { status: 'available', version: result.updateInfo.version }
        : { status: 'current', version: app.getVersion() };
    } catch (error) {
      return { status: 'error', message: error.message };
    }
  });
  ipcMain.handle('capitaly:download-update', async () => {
    try {
      await autoUpdater.downloadUpdate();
      return { status: 'downloading' };
    } catch (error) {
      return { status: 'error', message: error.message };
    }
  });
  ipcMain.handle('capitaly:install-update', () => {
    autoUpdater.quitAndInstall(true, true);
    return { status: 'installing' };
  });
  ipcMain.handle('capitaly:refresh-quotes', async (event, symbols, token = '') => {
    if (!Array.isArray(symbols)) return [];
    const tickers = [...new Set(symbols.map(value => String(value).trim().toUpperCase()))]
      .filter(value => /^[A-Z0-9^._-]{1,24}$/.test(value))
      .slice(0, 20);
    const results = [];
    let lastRequestAt = 0;
    for (let index = 0; index < tickers.length; index += 1) {
      const symbol = tickers[index];
      try {
        const cached = quoteCache.get(symbol);
        let quote = cached && Date.now() - cached.fetchedAt < 5 * 60 * 1000 ? cached : null;
        if (!quote) {
          const wait = Math.max(0, 3100 - (Date.now() - lastRequestAt));
          if (wait) await new Promise(resolve => setTimeout(resolve, wait));
          lastRequestAt = Date.now();
          const response = await fetch(`https://brapi.dev/api/quote/${encodeURIComponent(symbol)}`, {
            headers: token ? { Authorization: `Bearer ${String(token).trim()}` } : {},
            signal: AbortSignal.timeout(12000)
          });
          const body = await response.json();
          const item = body?.results?.[0];
          if (!response.ok || !Number.isFinite(Number(item?.regularMarketPrice))) {
            throw new Error(body?.message || `HTTP ${response.status || 502}`);
          }
          quote = { symbol, price: Number(item.regularMarketPrice), fetchedAt: Date.now(), currency: item.currency || 'BRL' };
          quoteCache.set(symbol, quote);
        }
        results.push(quote);
        if (!event.sender.isDestroyed()) event.sender.send('capitaly:quote-event', { symbol, status: 'ok', fetchedAt: quote.fetchedAt });
      } catch (error) {
        const failure = { symbol, error: error.message || 'Não foi possível obter a cotação.' };
        results.push(failure);
        if (!event.sender.isDestroyed()) event.sender.send('capitaly:quote-event', { symbol, status: 'error', message: failure.error });
      }
    }
    return results;
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 760,
    minHeight: 620,
    title: 'Capitaly FVJ',
    backgroundColor: '#f5f6f2',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  configureUpdater();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

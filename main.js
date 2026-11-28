const { app, BrowserWindow, desktopCapturer, ipcMain, session } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('node:path');
let mainWindow;
let sourcePickerWindow = null;
let availableScreenSources = [];
let resolveSourcePicker = null;

function finishSourcePicker(source = null) {
  const picker = sourcePickerWindow;
  const resolve = resolveSourcePicker;
  sourcePickerWindow = null;
  availableScreenSources = [];
  resolveSourcePicker = null;
  if (picker && !picker.isDestroyed()) picker.close();
  if (resolve) resolve(source);
}

function chooseScreenSource(sources) {
  if (sourcePickerWindow) return Promise.resolve(null);
  return new Promise(resolve => {
    availableScreenSources = sources;
    resolveSourcePicker = resolve;
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    sourcePickerWindow = new BrowserWindow({
      width: 960,
      height: 680,
      minWidth: 680,
      minHeight: 520,
      title: 'Escolher o que compartilhar — Enlace',
      backgroundColor: '#f5f6f2',
      autoHideMenuBar: true,
      parent,
      modal: Boolean(parent),
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        preload: path.join(__dirname, 'screen-picker-preload.js')
      }
    });
    const picker = sourcePickerWindow;
    picker.once('ready-to-show', () => picker.show());
    picker.on('closed', () => {
      if (sourcePickerWindow === picker) finishSourcePicker(null);
    });
    picker.loadFile(path.join(__dirname, 'screen-picker.html'));
  });
}

function sendUpdateEvent(type, data = {}) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('enlace:update-event', { type, ...data });
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 760,
    minHeight: 620,
    title: 'Enlace',
    backgroundColor: '#f5f6f2',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  ipcMain.handle('enlace:version', () => app.getVersion());
  ipcMain.handle('enlace:screen-picker-sources', event => {
    if (event.sender !== sourcePickerWindow?.webContents) return [];
    return availableScreenSources.map(source => ({
      id: source.id,
      name: source.name,
      kind: source.id.startsWith('screen:') ? 'screen' : 'window',
      thumbnail: source.thumbnail?.toDataURL() || ''
    }));
  });
  ipcMain.handle('enlace:screen-picker-select', (event, sourceId) => {
    if (event.sender !== sourcePickerWindow?.webContents) return false;
    const source = availableScreenSources.find(item => item.id === sourceId);
    if (!source) return false;
    finishSourcePicker(source);
    return true;
  });
  ipcMain.handle('enlace:screen-picker-cancel', event => {
    if (event.sender !== sourcePickerWindow?.webContents) return false;
    finishSourcePicker(null);
    return true;
  });
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('download-progress', progress => sendUpdateEvent('progress', { percent: Math.round(progress.percent) }));
  autoUpdater.on('update-downloaded', info => sendUpdateEvent('downloaded', { version: info.version }));
  autoUpdater.on('error', error => sendUpdateEvent('error', { message: error.message }));

  ipcMain.handle('enlace:check-updates', async () => {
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
  ipcMain.handle('enlace:download-update', async () => {
    try {
      await autoUpdater.downloadUpdate();
      return { status: 'downloaded' };
    } catch (error) {
      return { status: 'error', message: error.message };
    }
  });
  ipcMain.handle('enlace:install-update', () => {
    autoUpdater.quitAndInstall(true, true);
    return { status: 'installing' };
  });
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback, _stream) => {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 480, height: 270 },
        fetchWindowIcons: true
      });
      const source = sources.length ? await chooseScreenSource(sources) : null;
      callback(source ? { video: source } : {});
    } catch {
      callback({});
    }
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

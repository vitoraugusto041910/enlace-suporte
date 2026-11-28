const { app, BrowserWindow, desktopCapturer, dialog, ipcMain, session } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('node:path');
let mainWindow;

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
    autoUpdater.quitAndInstall();
    return { status: 'installing' };
  });
  // Native Windows source picker for the screen share preview in the prototype.
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback, _stream) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      if (!sources.length) {
        callback({});
        return;
      }
      const choice = await dialog.showMessageBox({
        type: 'question',
        title: 'Escolha o que compartilhar',
        message: 'Selecione uma tela ou janela para mostrar nesta demonstração.',
        buttons: [...sources.map(source => source.name), 'Cancelar'],
        cancelId: sources.length,
        defaultId: 0,
        noLink: true
      });
      callback(choice.response < sources.length ? { video: sources[choice.response] } : {});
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

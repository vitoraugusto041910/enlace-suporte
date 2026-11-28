const { app, BrowserWindow, desktopCapturer, ipcMain, session } = require('electron');
const { autoUpdater } = require('electron-updater');
const { WebSocketServer, WebSocket } = require('ws');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const SIGNAL_PORT = 41910;
let mainWindow;
let sourcePickerWindow = null;
let availableScreenSources = [];
let resolveSourcePicker = null;
let signalingServer = null;
const signalingRooms = new Map();

function sendSocketMessage(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function removeSocketFromRoom(socket) {
  const room = signalingRooms.get(socket.roomCode);
  if (!room) return;
  if (socket.isCreator) {
    for (const peer of room) {
      if (peer !== socket) {
        sendSocketMessage(peer, { type: 'room-closed' });
        peer.roomCode = null;
        peer.close(1000, 'The host closed the room');
      }
    }
    signalingRooms.delete(socket.roomCode);
    socket.roomCode = null;
    return;
  }
  room.delete(socket);
  for (const peer of room) sendSocketMessage(peer, { type: 'peer-left', peerId: socket.peerId });
  if (room.size === 0) signalingRooms.delete(socket.roomCode);
  socket.roomCode = null;
}

function startSignalingServer() {
  signalingServer = new WebSocketServer({ host: '0.0.0.0', port: SIGNAL_PORT, maxPayload: 256 * 1024 });
  signalingServer.on('connection', socket => {
    socket.peerId = randomUUID();
    socket.roomCode = null;
    socket.isCreator = false;
    socket.isSharing = false;
    socket.on('error', () => {});
    socket.on('message', raw => {
      let message;
      try { message = JSON.parse(raw.toString()); } catch { return; }

      if (message.type === 'create' || message.type === 'join') {
        if (socket.roomCode || !/^[A-Z]{3}[0-9]{4}$/.test(message.roomCode || '')) {
          sendSocketMessage(socket, { type: 'room-error', reason: 'invalid' });
          return;
        }
        let room = signalingRooms.get(message.roomCode);
        if (message.type === 'create') {
          if (room) {
            sendSocketMessage(socket, { type: 'room-error', reason: 'exists' });
            return;
          }
          room = new Set();
          signalingRooms.set(message.roomCode, room);
          socket.isCreator = true;
        } else if (!room) {
          sendSocketMessage(socket, { type: 'room-error', reason: 'not-found' });
          return;
        }
        if (room.size >= 2) {
          sendSocketMessage(socket, { type: 'room-error', reason: 'full' });
          return;
        }

        const peers = [...room].map(peer => peer.peerId);
        socket.roomCode = message.roomCode;
        room.add(socket);
        sendSocketMessage(socket, { type: 'joined', peerId: socket.peerId, peers, sharingPeers: [...room].filter(peer => peer !== socket && peer.isSharing).map(peer => peer.peerId) });
        for (const peer of room) {
          if (peer !== socket) sendSocketMessage(peer, { type: 'peer-joined', peerId: socket.peerId });
        }
        return;
      }

      const room = signalingRooms.get(socket.roomCode);
      if (!room) return;
      if (message.type === 'signal' && typeof message.to === 'string' && message.signal && typeof message.signal === 'object') {
        const target = [...room].find(peer => peer.peerId === message.to);
        if (target) sendSocketMessage(target, { type: 'signal', from: socket.peerId, signal: message.signal });
      } else if (message.type === 'sharing-state') {
        socket.isSharing = Boolean(message.active);
        for (const peer of room) {
          if (peer !== socket) sendSocketMessage(peer, { type: 'sharing-state', peerId: socket.peerId, active: socket.isSharing });
        }
      } else if (message.type === 'leave') {
        removeSocketFromRoom(socket);
      }
    });
    socket.on('close', () => removeSocketFromRoom(socket));
  });
  signalingServer.on('error', error => {
    if (error.code === 'EADDRINUSE') return;
    console.error('Signaling server error:', error);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('enlace:network-event', { type: 'server-error', message: error.message });
    }
  });
}

function getNetworkAddresses() {
  return Object.entries(os.networkInterfaces()).flatMap(([name, interfaces]) =>
    (interfaces || [])
      .filter(item => item.family === 'IPv4' && !item.internal)
      .map(item => ({ name, address: item.address }))
  );
}

async function addWindowsMissingFromCapture(capturedSources) {
  if (process.platform !== 'win32') return capturedSources;

  try {
    const { openWindows } = await import('get-windows');
    const windows = await openWindows();
    const knownHandles = new Set(capturedSources
      .map(source => /^window:([^:]+):/.exec(source.id)?.[1])
      .filter(Boolean));
    const iconCache = new Map();
    const additionalSources = [];

    for (const window of windows) {
      const title = window.title?.trim();
      const handle = String(window.id);
      if (!title || !handle || knownHandles.has(handle) || window.owner?.processId === process.pid) continue;
      knownHandles.add(handle);

      let appIcon = null;
      const executablePath = window.owner?.path;
      if (executablePath) {
        if (!iconCache.has(executablePath)) {
          iconCache.set(executablePath, app.getFileIcon(executablePath, { size: 'large' }).catch(() => null));
        }
        appIcon = await iconCache.get(executablePath);
      }

      additionalSources.push({
        id: `window:${handle}:0`,
        name: title,
        appIcon,
        nativeWindowFallback: true
      });
    }

    return [...capturedSources, ...additionalSources];
  } catch {
    return capturedSources;
  }
}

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
  ipcMain.handle('enlace:network-info', () => ({ port: SIGNAL_PORT, addresses: getNetworkAddresses() }));
  ipcMain.handle('enlace:screen-picker-sources', event => {
    if (event.sender !== sourcePickerWindow?.webContents) return [];
    return availableScreenSources.map(source => ({
      id: source.id,
      name: source.name,
      kind: source.id.startsWith('screen:') ? 'screen' : 'window',
      thumbnail: source.thumbnail?.toDataURL() || '',
      appIcon: source.appIcon?.toDataURL() || ''
    }));
  });
  ipcMain.handle('enlace:screen-picker-select', (event, sourceId) => {
    if (event.sender !== sourcePickerWindow?.webContents) return false;
    const source = availableScreenSources.find(item => item.id === sourceId);
    if (!source) return false;
    finishSourcePicker(source.nativeWindowFallback ? { id: source.id, name: source.name } : source);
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
      const capturedSources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 480, height: 270 },
        fetchWindowIcons: true
      });
      const sources = await addWindowsMissingFromCapture(capturedSources);
      const source = sources.length ? await chooseScreenSource(sources) : null;
      callback(source ? { video: source } : {});
    } catch {
      callback({});
    }
  });

  startSignalingServer();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => signalingServer?.close());

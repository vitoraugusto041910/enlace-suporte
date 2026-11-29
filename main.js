const { app, BrowserWindow, desktopCapturer, dialog, ipcMain, safeStorage, session } = require('electron');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const { autoUpdater } = require('electron-updater');
const { WebSocketServer, WebSocket } = require('ws');
const { isAuthorizedToKick, isValidSignalingMessage } = require('./signaling-protocol');
const { getIceServerConfiguration } = require('./ice-config');
const os = require('node:os');
const { randomBytes, randomUUID, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const SIGNAL_PORT = 41910;
let mainWindow;
let sourcePickerWindow = null;
let availableScreenSources = [];
let resolveSourcePicker = null;
let signalingServer = null;
let localScreenSharing = false;
let controlPermissionGranted = false;
let inputWorker = null;
let inputWorkerReady = null;
let remoteInputWindowStartedAt = 0;
let remoteInputWindowCount = 0;
let controlPermissionTimer = null;
const remoteInputPressedKeys = new Set();
const signalingRooms = new Map();
const scryptAsync = promisify(scrypt);
const AUTH_FILE = 'local-accounts.json';

function getAuthFilePath() {
  return path.join(app.getPath('userData'), AUTH_FILE);
}

async function readAuthStore() {
  try {
    const store = JSON.parse(await fs.readFile(getAuthFilePath(), 'utf8'));
    return { accounts: Array.isArray(store.accounts) ? store.accounts : [], remembered: typeof store.remembered === 'string' ? store.remembered : null };
  } catch (error) {
    if (error.code === 'ENOENT') return { accounts: [], remembered: null };
    throw new Error('Não foi possível ler os dados locais das contas.');
  }
}

async function writeAuthStore(store) {
  await fs.mkdir(app.getPath('userData'), { recursive: true });
  await fs.writeFile(getAuthFilePath(), JSON.stringify(store, null, 2), 'utf8');
}

function publicAccount(account) {
  return { username: account.username, displayName: account.displayName };
}

async function hashSecret(secret, salt) {
  return Buffer.from(await scryptAsync(secret, salt, 64));
}

async function verifySecret(secret, saltHex, hashHex) {
  if (typeof saltHex !== 'string' || typeof hashHex !== 'string') return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== 64) return false;
  const actual = await hashSecret(secret, Buffer.from(saltHex, 'hex'));
  return timingSafeEqual(actual, expected);
}

async function rememberAccount(store, account, remember) {
  if (!remember) {
    account.sessionSalt = null;
    account.sessionHash = null;
    store.remembered = null;
    return false;
  }
  if (!safeStorage.isEncryptionAvailable()) {
    account.sessionSalt = null;
    account.sessionHash = null;
    store.remembered = null;
    return false;
  }
  const token = randomBytes(32).toString('hex');
  const salt = randomBytes(16);
  account.sessionSalt = salt.toString('hex');
  account.sessionHash = (await hashSecret(token, salt)).toString('hex');
  store.remembered = safeStorage.encryptString(JSON.stringify({ username: account.username, token })).toString('base64');
  return true;
}

async function restoreRememberedAccount() {
  if (!safeStorage.isEncryptionAvailable()) return null;
  const store = await readAuthStore();
  if (!store.remembered) return null;
  try {
    const remembered = JSON.parse(safeStorage.decryptString(Buffer.from(store.remembered, 'base64')));
    const account = store.accounts.find(item => item.username === remembered.username);
    if (!account || !await verifySecret(remembered.token, account.sessionSalt, account.sessionHash)) {
      store.remembered = null;
      await writeAuthStore(store);
      return null;
    }
    return publicAccount(account);
  } catch {
    store.remembered = null;
    await writeAuthStore(store);
    return null;
  }
}

const INPUT_WORKER_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$source = @'
using System;
using System.Runtime.InteropServices;
public static class EnlaceRemoteInput {
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public UIntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public UIntPtr dwExtraInfo; }
  [StructLayout(LayoutKind.Explicit)] struct INPUTUNION { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public INPUTUNION U; }
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint count, INPUT[] inputs, int size);
  static void Send(INPUT input) { SendInput(1, new INPUT[] { input }, Marshal.SizeOf(typeof(INPUT))); }
  public static void Move(int x, int y) { Send(new INPUT { type=0, U=new INPUTUNION { mi=new MOUSEINPUT { dx=x, dy=y, dwFlags=0x8001 } } }); }
  public static void Mouse(uint flags, uint data) { Send(new INPUT { type=0, U=new INPUTUNION { mi=new MOUSEINPUT { mouseData=data, dwFlags=flags } } }); }
  public static void Wheel(int delta) { Mouse(0x0800, unchecked((uint)delta)); }
  public static void Key(ushort key, bool up) { Send(new INPUT { type=1, U=new INPUTUNION { ki=new KEYBDINPUT { wVk=key, dwFlags=up ? 0x0002u : 0u } } }); }
}
'@
Add-Type -TypeDefinition $source
$pressedKeys = [Collections.Generic.HashSet[int]]::new()
$pressedButtons = [Collections.Generic.HashSet[string]]::new()
[Console]::WriteLine('READY')
while ($null -ne ($line = [Console]::ReadLine())) {
  try {
    $command = $line | ConvertFrom-Json
    switch ($command.type) {
      'move' { [EnlaceRemoteInput]::Move([int]$command.x, [int]$command.y) }
      'buttonDown' {
        $flags = @{left=0x0002; right=0x0008; middle=0x0020}[$command.button]
        if ($null -ne $flags -and $pressedButtons.Add([string]$command.button)) { [EnlaceRemoteInput]::Mouse([uint32]$flags, 0) }
      }
      'buttonUp' {
        $flags = @{left=0x0004; right=0x0010; middle=0x0040}[$command.button]
        if ($null -ne $flags -and $pressedButtons.Remove([string]$command.button)) { [EnlaceRemoteInput]::Mouse([uint32]$flags, 0) }
      }
      'wheel' { [EnlaceRemoteInput]::Wheel([int]$command.delta) }
      'keyDown' { $key=[int]$command.key; if ($key -gt 0 -and $key -lt 256 -and $key -ne 0x5B -and $key -ne 0x5C -and $pressedKeys.Add($key)) { [EnlaceRemoteInput]::Key([uint16]$key, $false) } }
      'keyUp' { $key=[int]$command.key; if ($pressedKeys.Remove($key)) { [EnlaceRemoteInput]::Key([uint16]$key, $true) } }
      'releaseAll' {
        foreach ($key in @($pressedKeys)) { [EnlaceRemoteInput]::Key([uint16]$key, $true) }
        $pressedKeys.Clear()
        foreach ($button in @($pressedButtons)) { $flags=@{left=0x0004;right=0x0010;middle=0x0040}[$button]; [EnlaceRemoteInput]::Mouse([uint32]$flags, 0) }
        $pressedButtons.Clear()
      }
    }
  } catch { }
}
foreach ($key in @($pressedKeys)) { [EnlaceRemoteInput]::Key([uint16]$key, $true) }
foreach ($button in @($pressedButtons)) { $flags=@{left=0x0004;right=0x0010;middle=0x0040}[$button]; [EnlaceRemoteInput]::Mouse([uint32]$flags, 0) }
`;

function sendInputWorkerCommand(command) {
  if (!controlPermissionGranted || !inputWorker?.stdin.writable) return false;
  try {
    inputWorker.stdin.write(`${JSON.stringify(command)}\n`);
    return true;
  } catch { return false; }
}

function releaseRemoteInputs() {
  try { if (inputWorker?.stdin.writable) inputWorker.stdin.write('{"type":"releaseAll"}\n'); } catch { }
}

function startInputWorker() {
  if (process.platform !== 'win32') return Promise.reject(new Error('O controle remoto está disponível no Windows.'));
  if (inputWorkerReady) return inputWorkerReady;
  inputWorkerReady = new Promise((resolve, reject) => {
    const encodedScript = Buffer.from(INPUT_WORKER_SCRIPT, 'utf16le').toString('base64');
    const worker = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encodedScript], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    inputWorker = worker;
    worker.stdin.on('error', () => {});
    let output = '';
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      if (inputWorker === worker) { inputWorkerReady = null; inputWorker = null; }
      worker.kill();
      reject(new Error('O serviço local de entrada não iniciou.'));
    }, 10000);
    worker.stdout.on('data', data => {
      output += data.toString();
      if (output.includes('READY') && !settled) { settled = true; clearTimeout(timeout); resolve(); }
    });
    worker.once('error', error => {
      clearTimeout(timeout);
      if (inputWorker === worker) { inputWorkerReady = null; inputWorker = null; }
      if (!settled) { settled = true; reject(error); }
    });
    worker.once('exit', () => {
      clearTimeout(timeout);
      if (inputWorker !== worker) return;
      inputWorkerReady = null;
      inputWorker = null;
      controlPermissionGranted = false;
      clearTimeout(controlPermissionTimer);
      controlPermissionTimer = null;
      remoteInputPressedKeys.clear();
      if (!settled) { settled = true; reject(new Error('O serviço local de entrada foi encerrado.')); }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setTitle('Enlace — suporte em tempo real');
        mainWindow.webContents.send('enlace:control-event', { type: 'worker-stopped' });
      }
    });
  });
  return inputWorkerReady;
}

function revokeControlPermission() {
  controlPermissionGranted = false;
  clearTimeout(controlPermissionTimer);
  controlPermissionTimer = null;
  remoteInputPressedKeys.clear();
  releaseRemoteInputs();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setTitle('Enlace — suporte em tempo real');
}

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

function removePeerFromRoom(room, peer) {
  const roomCode = peer.roomCode;
  room.delete(peer);
  peer.roomCode = null;
  for (const otherPeer of room) {
    sendSocketMessage(otherPeer, { type: 'peer-left', peerId: peer.peerId });
  }
  if (room.size === 0) signalingRooms.delete(roomCode);
}

function startSignalingServer() {
  signalingServer = new WebSocketServer({ host: '0.0.0.0', port: SIGNAL_PORT, maxPayload: 600 * 1024 });
  signalingServer.on('connection', socket => {
    socket.peerId = randomUUID();
    socket.roomCode = null;
    socket.isCreator = false;
    socket.isSharing = false;
    socket.messageWindowStartedAt = Date.now();
    socket.messageWindowCount = 0;
    socket.on('error', () => {});
    socket.on('message', (raw, isBinary) => {
      const now = Date.now();
      if (now - socket.messageWindowStartedAt >= 10000) {
        socket.messageWindowStartedAt = now;
        socket.messageWindowCount = 0;
      }
      if (++socket.messageWindowCount > 300) {
        sendSocketMessage(socket, { type: 'protocol-error', reason: 'rate-limit' });
        socket.close(1008, 'Message rate limit exceeded');
        return;
      }
      const activeRoomSockets = signalingRooms.get(socket.roomCode);
      if (isBinary) {
        if (!activeRoomSockets || !socket.isSharing || raw.byteLength < 44 || raw.byteLength > 64 * 1024 ||
          raw.toString('ascii', 0, 4) !== 'ENL1' || raw.toString('ascii', 4, 40) !== socket.peerId) return;
        for (const peer of activeRoomSockets) {
          if (peer !== socket && peer.readyState === WebSocket.OPEN && peer.bufferedAmount < 750_000) {
            peer.send(raw, { binary: true });
          }
        }
        return;
      }
      let message;
      try { message = JSON.parse(raw.toString()); } catch (error) {
        console.warn('Invalid signaling JSON:', error.message);
        sendSocketMessage(socket, { type: 'protocol-error', reason: 'invalid-message' });
        return;
      }
      const maxMessageBytes = message?.type === 'screen-frame' ? 500 * 1024 : 128 * 1024;
      if (!isValidSignalingMessage(message) || raw.byteLength > maxMessageBytes) {
        sendSocketMessage(socket, { type: 'protocol-error', reason: 'invalid-message' });
        return;
      }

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
        if (room.size >= 3) {
          sendSocketMessage(socket, { type: 'room-error', reason: 'full' });
          return;
        }

        const peers = [...room].map(peer => peer.peerId);
        socket.roomCode = message.roomCode;
        room.add(socket);
        sendSocketMessage(socket, { type: 'joined', peerId: socket.peerId, hostPeerId: [...room].find(peer => peer.isCreator)?.peerId || socket.peerId, peers, sharingPeers: [...room].filter(peer => peer !== socket && peer.isSharing).map(peer => peer.peerId), sharingQualities: Object.fromEntries([...room].filter(peer => peer !== socket && peer.isSharing).map(peer => [peer.peerId, peer.shareQuality || 'standard'])) });
        for (const peer of room) {
          if (peer !== socket) sendSocketMessage(peer, { type: 'peer-joined', peerId: socket.peerId });
        }
        return;
      }

      const room = signalingRooms.get(socket.roomCode);
      if (!room) return;
      if (message.type === 'screen-frame') {
        const valid = socket.isSharing && Number.isInteger(message.frameId) && message.frameId >= 0 &&
          typeof message.data === 'string' && message.data.length <= (message.quality === '1080p' ? 480_000 : 80_000) && /^[A-Za-z0-9+/]+={0,2}$/.test(message.data);
        if (!valid) {
          sendSocketMessage(socket, { type: 'screen-frame-ack', frameId: message.frameId, accepted: false, forwarded: 0, reason: socket.isSharing ? 'payload-invalido' : 'estado-nao-compartilhando' });
          return;
        }
        const relay = JSON.stringify({ type: 'screen-frame', peerId: socket.peerId, frameId: message.frameId, quality: message.quality === '1080p' ? '1080p' : 'standard', data: message.data });
        let forwarded = 0;
        for (const peer of room) {
          if (peer !== socket && peer.readyState === WebSocket.OPEN && peer.bufferedAmount < 750_000) {
            peer.send(relay);
            forwarded++;
          }
        }
        sendSocketMessage(socket, { type: 'screen-frame-ack', frameId: message.frameId, accepted: true, forwarded });
      } else if (message.type === 'signal' && typeof message.to === 'string' && message.signal && typeof message.signal === 'object') {
        const target = [...room].find(peer => peer.peerId === message.to);
        if (target) sendSocketMessage(target, { type: 'signal', from: socket.peerId, signal: message.signal });
      } else if (message.type === 'sharing-state') {
        socket.isSharing = message.active;
        socket.shareQuality = message.quality === '1080p' ? '1080p' : 'standard';
        for (const peer of room) {
          if (peer !== socket) sendSocketMessage(peer, { type: 'sharing-state', peerId: socket.peerId, active: socket.isSharing, quality: socket.shareQuality });
        }
      } else if (message.type === 'kick' && isAuthorizedToKick(socket, message.peerId)) {
        const target = [...room].find(peer => peer.peerId === message.peerId && peer !== socket);
        if (!target) return;
        sendSocketMessage(target, { type: 'kicked' });
        removePeerFromRoom(room, target);
        target.close(1000, 'Removed by the room host');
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
  mainWindow.webContents.on('render-process-gone', () => revokeControlPermission());
}

app.whenReady().then(() => {
  ipcMain.handle('enlace:version', () => app.getVersion());
  ipcMain.handle('enlace:auth:restore', async event => {
    if (event.sender !== mainWindow?.webContents) return null;
    try { return await restoreRememberedAccount(); }
    catch (error) { return { error: error.message }; }
  });
  ipcMain.handle('enlace:auth:create-account', async (event, details = {}) => {
    if (event.sender !== mainWindow?.webContents) return { error: 'Solicitação inválida.' };
    const username = typeof details.username === 'string' ? details.username.trim().toLowerCase() : '';
    const displayName = typeof details.displayName === 'string' ? details.displayName.trim() : '';
    const password = typeof details.password === 'string' ? details.password : '';
    if (!/^[a-z0-9._-]{3,32}$/.test(username)) return { error: 'Use um login de 3 a 32 caracteres: letras, números, ponto, traço ou sublinhado.' };
    if (displayName.length < 2 || displayName.length > 40) return { error: 'O nome precisa ter entre 2 e 40 caracteres.' };
    if (password.length < 8 || password.length > 128) return { error: 'A senha precisa ter entre 8 e 128 caracteres.' };
    try {
      const store = await readAuthStore();
      if (store.accounts.some(account => account.username === username)) return { error: 'Esse login já está cadastrado neste computador.' };
      const salt = randomBytes(16);
      const account = {
        username,
        displayName,
        salt: salt.toString('hex'),
        passwordHash: (await hashSecret(password, salt)).toString('hex'),
        sessionSalt: null,
        sessionHash: null
      };
      const remembered = await rememberAccount(store, account, Boolean(details.remember));
      store.accounts.push(account);
      await writeAuthStore(store);
      return { account: publicAccount(account), remembered, rememberUnavailable: Boolean(details.remember && !remembered) };
    } catch (error) {
      console.error('Falha ao criar conta local:', error);
      return { error: error.message || 'Não foi possível salvar a conta neste computador.' };
    }
  });
  ipcMain.handle('enlace:auth:login', async (event, details = {}) => {
    if (event.sender !== mainWindow?.webContents) return { error: 'Solicitação inválida.' };
    const username = typeof details.username === 'string' ? details.username.trim().toLowerCase() : '';
    const password = typeof details.password === 'string' ? details.password : '';
    if (!username || !password) return { error: 'Informe seu login e sua senha.' };
    try {
      const store = await readAuthStore();
      const account = store.accounts.find(item => item.username === username);
      if (!account || !await verifySecret(password, account.salt, account.passwordHash)) return { error: 'Login ou senha incorretos.' };
      const remembered = await rememberAccount(store, account, Boolean(details.remember));
      await writeAuthStore(store);
      return { account: publicAccount(account), remembered, rememberUnavailable: Boolean(details.remember && !remembered) };
    } catch (error) {
      console.error('Falha ao entrar na conta local:', error);
      return { error: error.message || 'Não foi possível acessar os dados da conta.' };
    }
  });
  ipcMain.handle('enlace:auth:logout', async (event, username) => {
    if (event.sender !== mainWindow?.webContents) return false;
    try {
      const store = await readAuthStore();
      const account = store.accounts.find(item => item.username === username);
      if (account) { account.sessionSalt = null; account.sessionHash = null; }
      store.remembered = null;
      await writeAuthStore(store);
      return true;
    } catch (error) {
      console.error('Falha ao encerrar sessão local:', error);
      return false;
    }
  });
  ipcMain.handle('enlace:network-info', () => ({
    port: SIGNAL_PORT,
    addresses: getNetworkAddresses(),
    ...getIceServerConfiguration()
  }));
  ipcMain.handle('enlace:set-screen-sharing', (event, active) => {
    if (event.sender !== mainWindow?.webContents) return false;
    localScreenSharing = Boolean(active);
    if (!localScreenSharing) revokeControlPermission();
    return true;
  });
  ipcMain.handle('enlace:request-control-consent', async (event, participantId) => {
    if (event.sender !== mainWindow?.webContents || !localScreenSharing || process.platform !== 'win32') return false;
    const participant = /^[0-9a-f]{8}$/i.test(participantId || '') ? `Participante ${participantId}` : 'Um participante';
    const result = await dialog.showMessageBox(mainWindow, {
      type: 'question',
      title: 'Pedido de controle remoto',
      message: `${participant} quer controlar o mouse e o teclado deste computador.`,
      detail: 'Se permitir, ela poderá controlar o computador inteiro: mover o mouse, clicar e digitar, inclusive em aplicativos fora da janela transmitida. Só aceite se você conhece e confia nessa pessoa. Você pode revogar a permissão no Enlace a qualquer momento.',
      buttons: ['Permitir nesta sessão', 'Recusar'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    });
    if (result.response !== 0 || !localScreenSharing) return false;
    try {
      await startInputWorker();
      controlPermissionGranted = true;
      clearTimeout(controlPermissionTimer);
      controlPermissionTimer = setTimeout(() => {
        if (!controlPermissionGranted) return;
        revokeControlPermission();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('enlace:control-event', { type: 'expired' });
        }
      }, 30 * 60 * 1000);
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setTitle('Enlace — controle remoto ativo');
      return true;
    } catch (error) {
      console.error('Could not start remote input worker:', error);
      return false;
    }
  });
  ipcMain.handle('enlace:revoke-control', event => {
    if (event.sender !== mainWindow?.webContents) return false;
    revokeControlPermission();
    return true;
  });
  ipcMain.handle('enlace:remote-input', (event, input) => {
    if (event.sender !== mainWindow?.webContents || !controlPermissionGranted || !input || typeof input !== 'object') return false;
    const now = Date.now();
    if (now - remoteInputWindowStartedAt >= 1000) {
      remoteInputWindowStartedAt = now;
      remoteInputWindowCount = 0;
    }
    if (++remoteInputWindowCount > 180) return false;
    if (input.type === 'move' && Number.isFinite(input.x) && Number.isFinite(input.y)) {
      const x = Math.round(Math.max(0, Math.min(1, input.x)) * 65535);
      const y = Math.round(Math.max(0, Math.min(1, input.y)) * 65535);
      return sendInputWorkerCommand({ type: 'move', x, y });
    }
    if (['keyDown', 'keyUp'].includes(input.type) && Number.isInteger(input.key) && input.key > 0 && input.key < 256 && input.key !== 0x5B && input.key !== 0x5C) {
      if (input.type === 'keyDown') {
        const ctrl = remoteInputPressedKeys.has(0x11) || remoteInputPressedKeys.has(0xA2) || remoteInputPressedKeys.has(0xA3);
        const alt = remoteInputPressedKeys.has(0x12) || remoteInputPressedKeys.has(0xA4) || remoteInputPressedKeys.has(0xA5);
        const shift = remoteInputPressedKeys.has(0x10) || remoteInputPressedKeys.has(0xA0) || remoteInputPressedKeys.has(0xA1);
        const dangerousShortcut = (input.key === 0x73 && alt) ||
          (input.key === 0x2E && ctrl && alt) ||
          (input.key === 0x1B && ctrl && shift);
        if (dangerousShortcut) {
          releaseRemoteInputs();
          remoteInputPressedKeys.clear();
          return false;
        }
        remoteInputPressedKeys.add(input.key);
      } else {
        remoteInputPressedKeys.delete(input.key);
      }
      return sendInputWorkerCommand({ type: input.type, key: input.key });
    }
    if (['buttonDown', 'buttonUp'].includes(input.type) && ['left', 'right', 'middle'].includes(input.button)) {
      return sendInputWorkerCommand({ type: input.type, button: input.button });
    }
    if (input.type === 'wheel' && Number.isFinite(input.delta)) {
      return sendInputWorkerCommand({ type: 'wheel', delta: Math.round(Math.max(-1200, Math.min(1200, input.delta))) });
    }
    return false;
  });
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
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback, _stream) => {
    try {
      const capturedSources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 480, height: 270 },
        fetchWindowIcons: true
      });
      const sources = await addWindowsMissingFromCapture(capturedSources);
      const source = sources.length ? await chooseScreenSource(sources) : null;
      callback(source ? {
        video: source,
        ...(request.audioRequested && process.platform === 'win32' ? { audio: 'loopback' } : {})
      } : {});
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

app.on('before-quit', () => {
  revokeControlPermission();
  localScreenSharing = false;
  if (inputWorker?.stdin.writable) inputWorker.stdin.end();
  signalingServer?.close();
});

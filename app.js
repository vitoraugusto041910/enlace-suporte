const homeView = document.querySelector('#homeView');
const roomView = document.querySelector('#roomView');
const appShell = document.querySelector('#appShell');
const authScreen = document.querySelector('#authScreen');
const roomList = document.querySelector('#roomList');
const roomCodeInput = document.querySelector('#roomCode');
const stage = document.querySelector('#screenStage');
const screenVideo = document.querySelector('#screenVideo');
const remoteVideo = document.querySelector('#remoteVideo');
const remoteAudio = document.querySelector('#remoteAudio');
const remoteCanvas = document.querySelector('#remoteCanvas');
const remoteCanvasContext = remoteCanvas.getContext('2d');
const videoGrid = document.querySelector('#videoGrid');
const stageFullscreenButton = document.querySelector('#toggleStageFullscreen');
const stageFullscreenExitButton = document.querySelector('#exitStageFullscreen');
const mediaNotice = document.querySelector('#mediaNotice');
const dialog = document.querySelector('#infoDialog');
const mediaStats = globalThis.EnlaceMediaStats;
const mediaSettings = globalThis.EnlaceMediaSettings;
let activeRoom = null;
let roomHostPeerId = null;
let signalUsesTls = false;
let stream = null;
let remoteStream = null;
let remoteVideoEntry = null;
let selectedRemotePeerId = null;
let remoteSharing = false;
let remoteSharingPeers = new Set();
let remotePreviewStatusTimer = null;
let remoteFrameMode = false;
let remoteDirectVideoActive = false;
let fallbackRequestTimer = null;
let fallbackFrameTimer = null;
let directVideoRecoveryTimer = null;
let shareQuality = 'standard';
let shareSystemAudio = true;
let fallbackFrameBusy = false;
let fallbackFrameId = 0;
let lastRemoteFrameAt = 0;
let fallbackRequestCount = 0;
let fallbackSourceStatus = 'unknown';
const mediaDiagnostics = { encoded: 0, rtcChunksSent: 0, relaySent: 0, serverAccepted: 0, serverForwarded: 0, relayReceived: 0, rendered: 0, rejected: 0, lastError: 'nenhum' };
let signalSocket = null;
let peerId = null;
let roomPeers = new Set();
let peerConnections = new Map();
let roomIsHost = false;
let networkInfo = { port: 41910, addresses: [], iceServers: [{ urls: 'stun:stun.l.google.com:19302' }], warning: null };
let networkInfoPromise = Promise.resolve(networkInfo);
let controlGrantedByPeer = false;
let controlGrantedToPeer = false;
let controlRequestPending = false;
let controlPromptOpen = false;
let controlPeerId = null;
let controlPromptPeerId = null;
let pressedRemoteKeys = new Set();
let pressedRemoteButtons = new Set();
let lastPointerSentAt = 0;
let controlRequestTimer = null;
let toastTimer;
const rooms = [];
let currentAccount = null;

const authForm = document.querySelector('#authForm');
const authError = document.querySelector('#authError');
let authMode = 'login';

function setAuthMode(mode) {
  authMode = mode === 'create' ? 'create' : 'login';
  const creating = authMode === 'create';
  document.querySelector('#authEyebrow').textContent = creating ? 'CRIE SEU ESPAÇO' : 'BEM-VINDO DE VOLTA';
  document.querySelector('#authHeading').textContent = creating ? 'Crie sua conta' : 'Entre na sua conta';
  document.querySelector('#authDescription').textContent = creating
    ? 'Escolha um login e uma senha para usar neste computador.'
    : 'Use seu login e sua senha para continuar.';
  document.querySelector('#displayNameField').hidden = !creating;
  document.querySelector('#confirmPasswordField').hidden = !creating;
  document.querySelector('#authPassword').autocomplete = creating ? 'new-password' : 'current-password';
  document.querySelector('#authSubmit').textContent = creating ? 'Criar conta e entrar' : 'Entrar';
  document.querySelector('#authSwitchText').textContent = creating ? 'Já tem uma conta?' : 'Ainda não tem uma conta?';
  document.querySelector('#authSwitchButton').textContent = creating ? 'Fazer login' : 'Criar conta';
  authError.hidden = true;
}

function showAuthScreen(message = '') {
  currentAccount = null;
  appShell.hidden = true;
  authScreen.hidden = false;
  if (message) {
    authError.textContent = message;
    authError.hidden = false;
  }
}

function enterApp(account) {
  currentAccount = account;
  const displayName = account.displayName || account.username;
  const initial = [...displayName.trim()][0]?.toLocaleUpperCase('pt-BR') || 'E';
  document.querySelector('#profileName').textContent = displayName;
  document.querySelector('#profileLogin').textContent = `@${account.username}`;
  document.querySelector('#profileAvatar').textContent = initial;
  document.querySelector('#topAvatar').textContent = initial;
  authScreen.hidden = true;
  appShell.hidden = false;
}

document.querySelector('#authSwitchButton').addEventListener('click', () => {
  setAuthMode(authMode === 'login' ? 'create' : 'login');
});

authForm.addEventListener('submit', async event => {
  event.preventDefault();
  authError.hidden = true;
  const username = document.querySelector('#authUsername').value.trim();
  const password = document.querySelector('#authPassword').value;
  const remember = document.querySelector('#rememberLogin').checked;
  const submit = document.querySelector('#authSubmit');
  let details = { username, password, remember };
  if (authMode === 'create') {
    const displayName = document.querySelector('#authDisplayName').value.trim();
    const confirmation = document.querySelector('#authConfirmPassword').value;
    if (password !== confirmation) {
      authError.textContent = 'As senhas não coincidem.';
      authError.hidden = false;
      return;
    }
    details = { ...details, displayName };
  }

  submit.disabled = true;
  submit.textContent = authMode === 'create' ? 'Criando conta…' : 'Entrando…';
  try {
    const result = authMode === 'create'
      ? await window.enlaceApp?.createAccount?.(details)
      : await window.enlaceApp?.login?.(details);
    if (!result?.account) {
      authError.textContent = result?.error || 'Não foi possível acessar a conta. Tente novamente.';
      authError.hidden = false;
      return;
    }
    enterApp(result.account);
    authForm.reset();
    document.querySelector('#rememberLogin').checked = true;
    setAuthMode('login');
    if (result.rememberUnavailable) toast('Conta acessada, mas o Windows não disponibilizou o armazenamento seguro para manter a sessão.');
  } catch (error) {
    authError.textContent = error.message || 'Não foi possível acessar a conta. Tente novamente.';
    authError.hidden = false;
  } finally {
    submit.disabled = false;
    submit.textContent = authMode === 'create' ? 'Criar conta e entrar' : 'Entrar';
  }
});

document.querySelector('#logoutButton').addEventListener('click', async () => {
  if (!currentAccount) return;
  const account = currentAccount;
  if (activeRoom || stream) backHome();
  await window.enlaceApp?.logout?.(account.username);
  document.querySelector('#authUsername').value = account.username;
  document.querySelector('#authPassword').value = '';
  document.querySelector('#rememberLogin').checked = false;
  setAuthMode('login');
  showAuthScreen();
});

function toast(message) {
  const el = document.querySelector('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

function newCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  return Array.from({length:3}, () => letters[Math.floor(Math.random()*letters.length)]).join('') +
    Array.from({length:4}, () => digits[Math.floor(Math.random()*digits.length)]).join('');
}

function renderRooms() {
  if (!rooms.length) {
    roomList.innerHTML = '<div class="empty-state"><div class="empty-icon">⌁</div><b>Nenhuma sala por aqui</b><span>Crie uma sala para começar uma sessão.</span></div>';
    return;
  }
  roomList.innerHTML = rooms.map(room => `<div class="room-row"><span class="room-row-icon">⌁</span><span><b>Sala de suporte</b><small>Criada agora · Sessão temporária</small></span><span class="room-row-code">${room}</span></div>`).join('');
}

function showRoom(code, isHost) {
  activeRoom = code;
  roomIsHost = isHost;
  homeView.classList.remove('active-view');
  roomView.classList.add('active-view');
  document.querySelector('#crumbCurrent').textContent = `Sala ${code}`;
  document.querySelector('#roomCodeDisplay').textContent = code;
  document.querySelector('#roomTitle').textContent = isHost ? 'Sala pronta.' : 'Você entrou na sala.';
  const networkPanel = document.querySelector('#roomNetwork');
  networkPanel.hidden = !isHost;
  renderServerAddresses();
  renderParticipants();
  updateShareView();
}

function renderServerAddresses() {
  const container = document.querySelector('#roomServerAddresses');
  const addresses = networkInfo.addresses.length ? networkInfo.addresses : [{ name: 'Somente este computador', address: '127.0.0.1' }];
  container.replaceChildren(...addresses.map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ip-chip';
    button.dataset.address = item.address;
    button.textContent = `${item.name}: ${item.address}:${networkInfo.port}`;
    button.title = 'Copiar este endereço';
    return button;
  }));
}

function renderParticipants() {
  const people = [
    { peerId, name: currentAccount?.displayName || 'Você', detail: roomIsHost ? 'Anfitrião' : 'Você', host: peerId === roomHostPeerId, local: true },
    ...[...roomPeers].map(id => ({
      peerId: id,
      name: `Participante ${id.slice(0, 8)}`,
      detail: remoteSharingPeers.has(id) ? 'Transmitindo' : 'Conectado',
      host: id === roomHostPeerId,
      local: false
    }))
  ];
  const peopleList = document.querySelector('#peopleList');
  peopleList.replaceChildren(...people.map(person => {
    const row = document.createElement('div');
    row.className = 'person-row';
    const avatar = document.createElement('div');
    avatar.className = 'person-avatar';
    avatar.textContent = person.local ? (person.name[0] || 'V').toUpperCase() : 'P';
    const info = document.createElement('span');
    info.className = 'person-info';
    const name = document.createElement('b');
    name.textContent = person.name;
    const status = document.createElement('small');
    status.textContent = person.detail;
    info.append(name, status);
    row.append(avatar, info);
    if (person.host) {
      const hostLabel = document.createElement('span');
      hostLabel.className = 'host-label';
      hostLabel.textContent = 'ANFITRIÃO';
      row.append(hostLabel);
    }
    if (!person.local && remoteSharingPeers.has(person.peerId)) {
      const viewButton = document.createElement('button');
      viewButton.type = 'button';
      viewButton.className = 'participant-view-button';
      viewButton.dataset.viewPeer = person.peerId;
      viewButton.textContent = 'Ver tela';
      viewButton.setAttribute('aria-label', `Ver tela de ${person.name}`);
      row.append(viewButton);
    }
    if (roomIsHost && !person.local) {
      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'kick-button';
      removeButton.dataset.kickPeer = person.peerId;
      removeButton.textContent = 'Remover';
      removeButton.setAttribute('aria-label', `Remover ${person.name} da sala`);
      row.append(removeButton);
    }
    return row;
  }));
  document.querySelector('#peopleCount').textContent = people.length;
  document.querySelector('#participantCount').textContent = `${people.length} participante${people.length > 1 ? 's' : ''}`;
  document.querySelector('#roomTitle').textContent = roomPeers.size ? 'Conexão estabelecida.' : roomIsHost ? 'Sala pronta.' : 'Você entrou na sala.';
  renderRemoteShareSelector();
}

function renderRemoteShareSelector() {
  const sharers = [...remoteSharingPeers];
  if (!sharers.includes(selectedRemotePeerId)) selectedRemotePeerId = sharers[0] || null;
  for (const button of document.querySelectorAll('.participant-view-button')) {
    const active = button.dataset.viewPeer === selectedRemotePeerId;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    button.textContent = active ? 'Exibindo' : 'Ver tela';
  }
}

function createRemotePreview(entry) {
  const tile = document.createElement('div');
  tile.className = 'remote-preview-tile';
  tile.tabIndex = 0;
  tile.setAttribute('role', 'button');
  const video = document.createElement('video');
  video.autoplay = true;
  video.playsInline = true;
  video.muted = true;
  video.hidden = true;
  const canvas = document.createElement('canvas');
  canvas.hidden = true;
  const placeholder = document.createElement('span');
  placeholder.className = 'remote-preview-placeholder';
  placeholder.textContent = 'Conectando vídeo…';
  const label = document.createElement('span');
  label.className = 'remote-preview-label';
  tile.append(video, canvas, placeholder, label);
  const select = () => selectRemotePeer(entry.peerId);
  tile.addEventListener('click', select);
  tile.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      select();
    }
  });
  entry.previewTile = tile;
  entry.previewVideo = video;
  entry.previewCanvas = canvas;
  video.requestVideoFrameCallback?.(function onFrame() {
    if (entry.previewVideo !== video) return;
    const wasDirectVideoActive = entry.directVideoActive && Date.now() - entry.lastRemoteFrameAt < 2200;
    entry.directVideoActive = true;
    entry.lastRemoteFrameAt = Date.now();
    if (selectedRemotePeerId !== entry.peerId && !wasDirectVideoActive) renderRemoteTiles();
    video.requestVideoFrameCallback(onFrame);
  });
  video.addEventListener('playing', () => {
    if (!video.requestVideoFrameCallback && video.videoWidth > 0) {
      entry.directVideoActive = true;
      entry.lastRemoteFrameAt = Date.now();
      renderRemoteTiles();
    }
  });
  videoGrid.append(tile);
}

function removeRemotePreview(entry) {
  if (!entry.previewTile) return;
  entry.previewVideo.pause();
  entry.previewVideo.srcObject = null;
  entry.previewTile.remove();
  entry.previewVideo = null;
  entry.previewCanvas = null;
  entry.previewTile = null;
}

function renderRemoteTiles() {
  if (remoteSharingPeers.size && !remotePreviewStatusTimer) {
    remotePreviewStatusTimer = setInterval(renderRemoteTiles, 1000);
  } else if (!remoteSharingPeers.size && remotePreviewStatusTimer) {
    clearInterval(remotePreviewStatusTimer);
    remotePreviewStatusTimer = null;
  }
  for (const entry of peerConnections.values()) {
    if (!entry.previewTile) createRemotePreview(entry);
    const active = remoteSharingPeers.has(entry.peerId);
    const selected = active && entry.peerId === selectedRemotePeerId;
    const directActive = entry.directVideoActive && Date.now() - entry.lastRemoteFrameAt < 2200;
    const hasFallbackFrame = entry.hasFallbackFrame;
    const video = entry.previewVideo;
    const canvas = entry.previewCanvas;
    const placeholder = entry.previewTile.querySelector('.remote-preview-placeholder');
    const label = entry.previewTile.querySelector('.remote-preview-label');

    entry.previewTile.hidden = !active || selected;
    entry.previewTile.classList.toggle('loading', !directActive && !hasFallbackFrame);
    entry.previewTile.setAttribute('aria-label', `Selecionar transmissão de ${entry.peerId.slice(0, 8)}`);
    label.textContent = `${entry.peerId === roomHostPeerId ? 'Anfitrião' : 'Participante'} ${entry.peerId.slice(0, 8)}`;
    placeholder.hidden = directActive || hasFallbackFrame || selected;
    const hasLiveVideo = Boolean(entry.remoteStream?.getVideoTracks().some(track => track.readyState === 'live'));
    video.hidden = selected || !hasLiveVideo;
    canvas.hidden = selected || directActive || !hasFallbackFrame;
    if (entry.remoteStream && video.srcObject !== entry.remoteStream) {
      video.srcObject = entry.remoteStream;
      video.play().catch(() => {});
    }
  }
  remoteVideo.classList.toggle('remote-focus', Boolean(remoteSharing && selectedRemotePeerId && !remoteFrameMode));
  remoteCanvas.classList.toggle('remote-focus', Boolean(remoteSharing && selectedRemotePeerId && remoteFrameMode));
}

document.querySelector('#peopleList')?.addEventListener('click', event => {
  const viewButton = event.target.closest('button[data-view-peer]');
  if (viewButton) {
    selectRemotePeer(viewButton.dataset.viewPeer);
    return;
  }
  const kickButton = event.target.closest('button[data-kick-peer]');
  if (!roomIsHost || !kickButton || signalSocket?.readyState !== WebSocket.OPEN) return;
  const targetId = kickButton.dataset.kickPeer;
  if (!roomPeers.has(targetId) || !window.confirm(`Remover ${targetId.slice(0, 8)} da sala?`)) return;
  signalSocket.send(JSON.stringify({ type: 'kick', peerId: targetId }));
});

function selectRemotePeer(id) {
  if (!remoteSharingPeers.has(id)) return;
  const entry = peerConnections.get(id);
  if (!entry) return;
  if (controlPeerId && controlPeerId !== id && (controlGrantedByPeer || controlGrantedToPeer || controlRequestPending)) {
    resetControlState(true);
  }
  selectedRemotePeerId = id;
  remoteVideoEntry = entry;
  remoteStream = entry.remoteStream || null;
  remoteVideo.srcObject = remoteStream;
  remoteVideo.muted = true;
  remoteAudio.srcObject = remoteStream;
  remoteAudio.muted = !remoteStream?.getAudioTracks().some(track => track.readyState === 'live');
  remoteFrameMode = Boolean(entry.relayActive && Date.now() - entry.lastRelayFrameAt < 2200);
  lastRemoteFrameAt = entry.lastRemoteFrameAt || 0;
  remoteDirectVideoActive = Boolean(entry.directVideoActive && Date.now() - entry.lastRemoteFrameAt < 2200);
  fallbackRequestCount = 0;
  fallbackSourceStatus = 'unknown';
  if (!remoteFrameMode) {
    remoteCanvas.width = 0;
    remoteCanvas.height = 0;
  }
  remoteVideo.play().catch(() => {});
  remoteAudio.play().catch(() => {
    remoteAudio.muted = true;
    updateRemoteAudioControl();
  });
  renderRemoteShareSelector();
  updateShareView();
  scheduleFallbackRequest();
}

function ensureSelectedRemotePeer() {
  if (selectedRemotePeerId && remoteSharingPeers.has(selectedRemotePeerId)) {
    selectRemotePeer(selectedRemotePeerId);
    return;
  }
  const nextPeerId = remoteSharingPeers.values().next().value;
  if (nextPeerId) selectRemotePeer(nextPeerId);
  else {
    selectedRemotePeerId = null;
    remoteVideoEntry = null;
    remoteStream = null;
    remoteVideo.srcObject = null;
    remoteAudio.srcObject = null;
    remoteAudio.muted = true;
    remoteCanvas.width = 0;
    remoteCanvas.height = 0;
    remoteFrameMode = false;
  }
}

function backHome() {
  activeRoom = null;
  roomHostPeerId = null;
  selectedRemotePeerId = null;
  signalUsesTls = false;
  updateTransportSecurityNotice();
  stopShare('Aguardando compartilhamento', false);
  if (signalSocket) {
    try { signalSocket.send(JSON.stringify({ type: 'leave' })); } catch {}
    signalSocket.close();
    signalSocket = null;
  }
  for (const peer of peerConnections.values()) peer.connection.close();
  for (const peer of peerConnections.values()) removeRemotePreview(peer);
  peerConnections.clear();
  roomPeers.clear();
  peerId = null;
  remoteSharing = false;
  remoteSharingPeers.clear();
  remoteStream = null;
  remoteVideoEntry = null;
  remoteVideo.srcObject = null;
  remoteAudio.srcObject = null;
  remoteAudio.muted = true;
  remoteCanvas.width = 0;
  remoteCanvas.height = 0;
  remoteFrameMode = false;
  remoteDirectVideoActive = false;
  lastRemoteFrameAt = 0;
  fallbackRequestCount = 0;
  fallbackSourceStatus = 'unknown';
  clearTimeout(fallbackRequestTimer);
  stopFallbackFrames();
  updateShareView();
  resetControlState();
  roomView.classList.remove('active-view');
  homeView.classList.add('active-view');
  document.querySelector('#crumbCurrent').textContent = 'Visão geral';
}

function updateTransportSecurityNotice() {
  const notice = document.querySelector('.screen-footer > span:first-child');
  if (!notice) return;
  notice.textContent = signalUsesTls
    ? '◈ Mídia WebRTC criptografada · Sinalização e fallback com TLS · Sem gravação nesta versão'
    : '◈ Mídia WebRTC criptografada · Sinalização e fallback sem TLS · Sem gravação nesta versão';
}

function resetShare() {
  stopShare('Aguardando compartilhamento');
}

function updateShareView() {
  const localSharing = Boolean(stream?.getVideoTracks().some(track => track.readyState === 'live'));
  const remoteSharerCount = remoteSharingPeers.size || Number(remoteSharing);
  const sharingCount = Number(localSharing) + remoteSharerCount;
  stageFullscreenButton.hidden = sharingCount === 0;
  videoGrid.hidden = sharingCount === 0;
  videoGrid.dataset.count = String(sharingCount);
  screenVideo.hidden = !localSharing;
  remoteVideo.hidden = !remoteSharing || !selectedRemotePeerId || remoteFrameMode;
  remoteCanvas.hidden = !remoteSharing || !selectedRemotePeerId || !remoteFrameMode;
  stage.querySelector('.stage-empty').hidden = sharingCount > 0;
  document.querySelector('#liveBadge').hidden = !localSharing;
  document.querySelector('#remoteLiveBadge').hidden = !remoteSharing;
  document.querySelector('#shareScreen').hidden = localSharing;
  document.querySelector('#switchScreen').hidden = !localSharing;
  document.querySelector('#stopShare').hidden = !localSharing;
  document.querySelector('#screenStatus').textContent = localSharing && remoteSharing
    ? 'Vocês estão compartilhando'
    : localSharing ? 'Você está compartilhando'
      : remoteSharing ? 'Outra pessoa está compartilhando'
        : 'Aguardando compartilhamento';
  updateMediaNotice();
  updateRemoteAudioControl();
  updateControlView();
  renderRemoteShareSelector();
  renderRemoteTiles();
}

function updateRemoteAudioControl() {
  const button = document.querySelector('#toggleRemoteAudio');
  const hasAudio = Boolean(remoteAudio.srcObject?.getAudioTracks().some(track => track.readyState === 'live'));
  button.hidden = !hasAudio;
  button.textContent = remoteAudio.muted ? '🔇 Ativar áudio' : '🔊 Silenciar áudio';
}

document.querySelector('#toggleRemoteAudio').addEventListener('click', async () => {
  remoteAudio.muted = !remoteAudio.muted;
  try {
    await remoteAudio.play();
  } catch {
    remoteAudio.muted = true;
    toast('Não foi possível reproduzir o áudio recebido.');
  }
  updateRemoteAudioControl();
});

function updateControlView() {
  const button = document.querySelector('#toggleControl');
  const description = document.querySelector('#controlDescription');
  if (!button || !description) return;
  button.disabled = false;
  button.classList.toggle('on', controlGrantedByPeer || controlGrantedToPeer);
  if (controlGrantedByPeer) {
    const videoReady = lastRemoteFrameAt && Date.now() - lastRemoteFrameAt < 2200;
    description.textContent = videoReady
      ? 'Você pode controlar o computador da outra pessoa. Clique na imagem para enviar mouse e teclado.'
      : 'Permissão concedida; aguardando a imagem da tela. O mouse só funciona quando o vídeo aparecer.';
    button.textContent = 'Encerrar controle remoto';
  } else if (controlGrantedToPeer) {
    description.textContent = 'A pessoa conectada pode controlar este computador. Você pode interromper a permissão agora.';
    button.textContent = 'Desativar controle remoto';
  } else if (controlRequestPending) {
    description.textContent = 'Pedido enviado. A outra pessoa precisa aprovar no computador que está compartilhando.';
    button.textContent = 'Pedido enviado';
    button.disabled = true;
  } else if (remoteSharing) {
    description.textContent = 'Solicite o controle do computador. A outra pessoa precisará aprovar.';
    button.textContent = 'Solicitar controle';
  } else if (stream) {
    description.textContent = 'Sua tela está compartilhada. Um pedido de controle aparecerá para você aprovar.';
    button.textContent = 'Aguardando pedido';
    button.disabled = true;
  } else {
    description.textContent = 'O controle começa desligado. Quem compartilha precisa aprovar cada pedido.';
    button.textContent = 'Compartilhe uma tela para começar';
    button.disabled = true;
  }
}

function updateMediaNotice() {
  if (!mediaNotice || !remoteSharing || remoteFrameMode) {
    if (mediaNotice) mediaNotice.hidden = true;
    return;
  }
  if (lastRemoteFrameAt && Date.now() - lastRemoteFrameAt < 2200) {
    mediaNotice.hidden = true;
    return;
  }
  const states = [...peerConnections.values()].map(entry => entry.connection.connectionState);
  const iceStates = [...peerConnections.values()].map(entry => entry.connection.iceConnectionState);
  if (states.includes('failed') || iceStates.includes('failed')) {
    mediaNotice.textContent = 'A sala conectou, mas a rede bloqueou o caminho do vídeo. Pode ser necessário liberar UDP ou usar uma rede com TURN.';
  } else if (fallbackRequestCount > 0) {
    const fallbackMessages = {
      waiting: 'A captura de tela do computador remoto está iniciando…',
      missing: 'O outro computador anunciou a transmissão, mas não há uma captura de tela ativa.',
      ready: 'A captura remota está ativa; aguardando os quadros da transmissão…',
      oversize: 'A imagem remota está muito grande; ajustando a qualidade para transmitir…',
      encodeerror: 'O Windows não conseguiu preparar um quadro da captura remota.',
      senderror: 'O envio do quadro remoto falhou; tentando novamente em pacotes menores.',
      decodeerror: 'O quadro chegou, mas n\u00e3o p\u00f4de ser exibido neste computador.'
    };
    mediaNotice.textContent = fallbackMessages[fallbackSourceStatus] || 'Ainda sem quadros do computador remoto. Tentando recuperar a transmissão…';
  } else if (states.includes('connected')) {
    mediaNotice.textContent = 'Canal de vídeo conectado; aguardando o primeiro quadro da tela.';
  } else {
    mediaNotice.textContent = 'Conectando o vídeo entre os computadores…';
  }
  mediaNotice.hidden = false;
}

function updateMediaDiagnostics() {
  const output = document.querySelector('#mediaDiagnosticsOutput');
  if (!output) return;
  const localTrack = stream?.getVideoTracks().find(track => track.readyState === 'live');
  const localAudioTrack = stream?.getAudioTracks().find(track => track.readyState === 'live');
  const remoteAudioTracks = remoteStream?.getAudioTracks() || [];
  const captureFps = localTrack?.getSettings?.().frameRate;
  const rtc = [...peerConnections.values()].map(entry => {
    const videoSender = entry.transceiver.sender;
    const audioSender = entry.audioTransceiver.sender;
    return `${entry.peerId.slice(0, 8)}:${entry.connection.connectionState}/${entry.frameChannel?.readyState || 'sem-canal'} video=${videoSender.track?.readyState || 'sem-faixa'}:${entry.transceiver.currentDirection || entry.transceiver.direction} audio=${audioSender.track?.readyState || 'sem-faixa'}:${entry.audioTransceiver.currentDirection || entry.audioTransceiver.direction}`;
  }).join('\n') || 'nenhum';
  output.textContent = [
    `Versao: ${document.querySelector('#appVersion')?.textContent || 'aplicativo'}`,
    `Papel: ${roomIsHost ? 'anfitriao' : 'convidado'} | Sala: ${activeRoom || 'fora da sala'}`,
    `Captura local: ${localTrack ? `${localTrack.readyState} ${screenVideo.videoWidth}x${screenVideo.videoHeight}` : 'desligada'}`,
    `FPS da captura: ${captureFps || 'indisponivel'} (meta: ${mediaSettings.getScreenShareSettings(shareQuality).maxFramerate})`,
    `Audio local: ${localAudioTrack ? `${localAudioTrack.readyState} ${localAudioTrack.enabled ? 'ativo' : 'desativado'}` : 'sem faixa de audio'}`,
    `Audio remoto: ${remoteAudioTracks.filter(track => track.readyState === 'live').length} faixa(s) ativa(s) | reproducao: ${remoteAudio.muted ? 'silenciada' : remoteAudio.paused ? 'pausada' : 'ativa'}`,
    `Compartilhando remoto: ${[...remoteSharingPeers].map(id => id.slice(0, 8)).join(', ') || 'nenhum'}`,
    `Socket da sala: ${signalSocket?.readyState === WebSocket.OPEN ? 'aberto' : 'fechado'}`,
    `Quadros codificados: ${mediaDiagnostics.encoded}`,
    `Pedaços enviados por WebRTC: ${mediaDiagnostics.rtcChunksSent}`,
    `Quadros enviados ao relay: ${mediaDiagnostics.relaySent}`,
    `Relay aceitos pelo host: ${mediaDiagnostics.serverAccepted}`,
    `Destinatarios alcancados pelo relay: ${mediaDiagnostics.serverForwarded}`,
    `Quadros relay recebidos: ${mediaDiagnostics.relayReceived}`,
    `Quadros desenhados na tela: ${mediaDiagnostics.rendered}`,
    `Quadros descartados: ${mediaDiagnostics.rejected}`,
    `Ultimo erro: ${mediaDiagnostics.lastError}`,
    `Conexoes RTC:\n${rtc}`
  ].join('\n');
}

document.querySelector('#mediaDiagnosticsButton')?.addEventListener('click', () => {
  updateMediaDiagnostics();
  updateWebRtcDiagnostics();
  document.querySelector('#mediaDiagnosticsDialog')?.showModal();
});
document.querySelector('#closeMediaDiagnostics')?.addEventListener('click', () => document.querySelector('#mediaDiagnosticsDialog')?.close());
document.querySelector('#closeMediaDiagnosticsButton')?.addEventListener('click', () => document.querySelector('#mediaDiagnosticsDialog')?.close());

function formatMetric(value, digits = 0) {
  return value === null || value === undefined ? 'n/d' : Number(value.toFixed(digits)).toString();
}

function formatMediaMetrics(metrics, mediaType, direction) {
  if (!metrics) return `${mediaType} ${direction}: sem faixa`;
  const fps = metrics.fps === null ? 'n/d' : formatMetric(metrics.fps, 1);
  const details = [`bytes=${formatMetric(metrics.bytes)}`];
  if (mediaType === 'vídeo') {
    details.push(`quadros=${formatMetric(metrics.frames)}`);
    if (direction === 'recebidos') {
      details.push(`decodificados=${formatMetric(metrics.decoded)}`, `descartados=${formatMetric(metrics.dropped)}`);
    }
    details.push(`FPS=${fps}`);
  } else {
    details.push(`pacotes=${formatMetric(metrics.packets)}`);
    if (direction === 'recebidos') {
      details.push(`pacotes perdidos=${formatMetric(metrics.packetsLost)}`);
      if (metrics.jitter !== null) details.push(`jitter=${formatMetric(metrics.jitter * 1000, 1)}ms`);
    }
  }
  return `${mediaType} ${direction}: ${details.join('; ')}`;
}

async function updateWebRtcDiagnostics() {
  const output = document.querySelector('#webRtcDiagnosticsOutput');
  if (!output) return;
  const entries = [...peerConnections.values()];
  if (!entries.length) {
    output.textContent = 'Nenhum participante WebRTC conectado.';
    return;
  }

  output.textContent = 'Consultando estatísticas…';
  const summaries = await Promise.all(entries.map(async entry => {
    try {
      const stats = mediaStats.summarizePeerStats(await entry.connection.getStats());
      const route = stats.route === 'relay' ? 'relay TURN'
        : stats.route === 'direct' ? 'direto via STUN'
          : stats.route === 'local' ? 'direto local' : 'indisponível';
      const rtt = stats.roundTripTime === null ? 'n/d' : `${formatMetric(stats.roundTripTime * 1000, 1)}ms`;
      return [
        `Participante ${entry.peerId.slice(0, 8)} · rota ICE: ${route} · RTT: ${rtt}`,
        formatMediaMetrics(stats.videoIn, 'vídeo', 'recebidos'),
        formatMediaMetrics(stats.videoOut, 'vídeo', 'enviados'),
        formatMediaMetrics(stats.audioIn, 'áudio', 'recebidos'),
        formatMediaMetrics(stats.audioOut, 'áudio', 'enviados')
      ].join('\n');
    } catch (error) {
      return `Participante ${entry.peerId.slice(0, 8)} · falha ao consultar WebRTC: ${error.message || error}`;
    }
  }));
  output.textContent = summaries.join('\n\n');
}

remoteVideo.addEventListener('loadeddata', updateMediaNotice);
remoteVideo.addEventListener('playing', updateMediaNotice);
remoteVideo.addEventListener('playing', () => {
  if (remoteVideo.videoWidth > 0) noteRemoteVideoFrame();
});

function noteRemoteVideoFrame() {
  const now = Date.now();
  const wasDirectVideoActive = remoteDirectVideoActive && now - lastRemoteFrameAt < 2200;
  lastRemoteFrameAt = now;
  if (remoteVideoEntry) {
    remoteVideoEntry.directVideoActive = true;
    remoteVideoEntry.lastRemoteFrameAt = lastRemoteFrameAt;
    remoteVideoEntry.relayActive = false;
    remoteVideoEntry.lastRelayFrameAt = 0;
  }
  if (!remoteDirectVideoActive) {
    remoteDirectVideoActive = true;
    sendFallbackCommand('fallback:stop');
  }
  if (remoteFrameMode) {
    remoteFrameMode = false;
    sendFallbackCommand('fallback:stop');
    updateShareView();
  } else if (!wasDirectVideoActive) {
    updateMediaNotice();
    updateControlView();
  }
}

function watchForDirectVideoRecovery() {
  if (directVideoRecoveryTimer) return;
  directVideoRecoveryTimer = setInterval(async () => {
    const entry = remoteVideoEntry;
    if (!remoteSharing || !remoteFrameMode || !entry) {
      clearInterval(directVideoRecoveryTimer);
      directVideoRecoveryTimer = null;
      return;
    }
    try {
      const stats = await entry.connection.getStats();
      const inbound = [...stats.values()].find(report => report.type === 'inbound-rtp' && (report.kind === 'video' || report.mediaType === 'video'));
      if (!inbound || !Number.isFinite(inbound.framesDecoded)) return;
      const currentFrames = inbound.framesDecoded;
      const previousFrames = entry.lastRecoveryFramesDecoded;
      entry.lastRecoveryFramesDecoded = currentFrames;
      if (previousFrames === undefined || currentFrames <= previousFrames) return;

      // The video element can be hidden behind the relay canvas, so its frame
      // callback may stop firing. WebRTC stats still reveal when RTP recovers.
      const now = Date.now();
      entry.directVideoActive = true;
      entry.lastRemoteFrameAt = now;
      entry.relayActive = false;
      entry.lastRelayFrameAt = 0;
      lastRemoteFrameAt = now;
      remoteDirectVideoActive = true;
      remoteFrameMode = false;
      sendFallbackCommand('fallback:stop');
      updateShareView();
    } catch (error) {
      console.debug('Falha ao verificar recuperacao do video WebRTC:', error);
    }
  }, 900);
}

if (typeof remoteVideo.requestVideoFrameCallback === 'function') {
  const watchRemoteVideoFrames = () => {
    remoteVideo.requestVideoFrameCallback(() => {
      noteRemoteVideoFrame();
      watchRemoteVideoFrames();
    });
  };
  watchRemoteVideoFrames();
}

function sendFallbackCommand(command) {
  for (const entry of peerConnections.values()) {
    if (entry.frameChannel?.readyState === 'open') entry.frameChannel.send(command);
  }
}

function stopFallbackFrames() {
  clearInterval(fallbackFrameTimer);
  fallbackFrameTimer = null;
  fallbackFrameBusy = false;
}

function scheduleFallbackRequest() {
  clearTimeout(fallbackRequestTimer);
  fallbackRequestTimer = setTimeout(() => {
    if (!remoteSharing) return;
    const now = Date.now();
    const waitingPeers = [...peerConnections.values()].filter(entry =>
      entry.peerId === selectedRemotePeerId && remoteSharingPeers.has(entry.peerId) && entry.frameChannel?.readyState === 'open' &&
      (!entry.lastRemoteFrameAt || now - entry.lastRemoteFrameAt >= 2200)
    );
    if (waitingPeers.length) {
      remoteDirectVideoActive = false;
      fallbackRequestCount += waitingPeers.length;
      for (const entry of waitingPeers) {
        entry.directVideoActive = false;
        entry.frameChannel.send('fallback:start');
      }
      updateMediaNotice();
    }
    updateControlView();
    scheduleFallbackRequest();
  }, 1800);
}

function startFallbackFrames() {
  if (fallbackFrameTimer) return;
  const settings = mediaSettings.getScreenShareSettings(shareQuality);
  fallbackFrameTimer = setInterval(async () => {
    const fallbackEntries = [...peerConnections.values()].filter(entry => entry.fallbackRequested);
    const channels = fallbackEntries.map(entry => entry.frameChannel).filter(channel => channel?.readyState === 'open');
    const relayOpen = signalSocket?.readyState === WebSocket.OPEN && Boolean(peerId) && fallbackEntries.length > 0;
    const sourceTrack = stream?.getVideoTracks().find(track => track.readyState === 'live');
    if (!fallbackEntries.length || (!channels.length && !relayOpen) || !sourceTrack || screenVideo.videoWidth <= 0 || screenVideo.videoHeight <= 0 || fallbackFrameBusy || (channels.length && channels.every(channel => channel.bufferedAmount > 250_000) && !relayOpen)) return;
    fallbackFrameBusy = true;
    try {
      const canvas = document.createElement('canvas');
      const highQuality = shareQuality === '1080p';
      const maxBytes = settings.maxFrameBytes;
      let scale = highQuality ? Math.min(1, 1920 / screenVideo.videoWidth, 1080 / screenVideo.videoHeight) : Math.min(1, 800 / screenVideo.videoWidth, 450 / screenVideo.videoHeight);
      let quality = highQuality ? 0.72 : 0.34;
      let blob = null;
      for (let attempt = 0; attempt < (highQuality ? 16 : 12); attempt++) {
        canvas.width = Math.max(1, Math.round(screenVideo.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(screenVideo.videoHeight * scale));
        canvas.getContext('2d').drawImage(screenVideo, 0, 0, canvas.width, canvas.height);
        blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (!blob) break;
        if (blob.size <= maxBytes) break;
        if (quality > 0.12) quality = Math.max(0.12, quality * 0.72);
        else { scale = Math.max(0.2, scale * 0.75); quality = 0.24; }
      }
      if (!blob || blob.size > maxBytes) {
        mediaDiagnostics.lastError = blob ? `quadro acima do limite: ${blob.size} bytes` : 'canvas.toBlob retornou vazio';
        updateMediaDiagnostics();
        for (const channel of channels) if (channel.readyState === 'open') channel.send(blob ? 'fallback:oversize' : 'fallback:encodeerror');
        return;
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      mediaDiagnostics.encoded++;
      const chunkSize = 8_000;
      const totalChunks = Math.ceil(bytes.length / chunkSize);
      if (!totalChunks || totalChunks > 48) return;
      const frameId = ++fallbackFrameId;
      for (const channel of channels) {
        if (channel.readyState !== 'open' || channel.bufferedAmount > 250_000) continue;
        for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
          if (channel.readyState !== 'open') break;
          const start = chunkIndex * chunkSize;
          const chunk = bytes.subarray(start, Math.min(start + chunkSize, bytes.length));
          const packet = new ArrayBuffer(8 + chunk.length);
          const view = new DataView(packet);
          view.setUint32(0, frameId);
          view.setUint16(4, chunkIndex);
          view.setUint16(6, totalChunks);
          new Uint8Array(packet, 8).set(chunk);
          channel.send(packet);
          mediaDiagnostics.rtcChunksSent++;
        }
      }
      // The data channel is reliable. Sending every fallback frame through both
      // transports duplicates frames and needlessly competes with live RTP.
      // Use the room relay only when no healthy peer data channel can carry it.
      const useRoomRelay = !channels.some(channel => channel.readyState === 'open' && channel.bufferedAmount <= 250_000);
      if (useRoomRelay && signalSocket?.readyState === WebSocket.OPEN && peerId) {
        let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        }
        signalSocket.send(JSON.stringify({ type: 'screen-frame', frameId, quality: highQuality ? '1080p' : 'standard', data: btoa(binary) }));
        mediaDiagnostics.relaySent++;
      }
      updateMediaDiagnostics();
    } catch (error) {
      console.error('Falha ao enviar quadro da tela:', error);
      mediaDiagnostics.lastError = `envio: ${error.message || error}`;
      updateMediaDiagnostics();
      try {
        const channel = [...peerConnections.values()].find(entry => entry.frameChannel?.readyState === 'open')?.frameChannel;
        if (channel) channel.send('fallback:senderror');
      } catch {}
    } finally {
      fallbackFrameBusy = false;
    }
  }, settings.fallbackInterval);
}

function receiveFallbackPacket(entry, packet, fromRoomRelay = false) {
  const view = new DataView(packet);
  const frameId = view.getUint32(0);
  const chunkIndex = view.getUint16(4);
  const totalChunks = view.getUint16(6);
  entry.lastRenderedFrameId ||= 0;
  const maxFrameBytes = entry.remoteQuality === '1080p' ? 350_000 : 56_000;
  if (!totalChunks || totalChunks > 48 || chunkIndex >= totalChunks || frameId <= entry.lastRenderedFrameId) {
    mediaDiagnostics.rejected++;
    updateMediaDiagnostics();
    return;
  }
  if (!fromRoomRelay && entry.directVideoActive && Date.now() - entry.lastRemoteFrameAt < 2200) {
    mediaDiagnostics.rejected++;
    mediaDiagnostics.lastError = 'fallback P2P ignorado porque RTP parece ativo';
    updateMediaDiagnostics();
    return;
  }
  const chunk = new Uint8Array(packet, 8);
  entry.incomingFrames ||= new Map();
  let frame = entry.incomingFrames.get(frameId);
  if (!frame) {
    if (entry.incomingFrames.size >= 3) entry.incomingFrames.delete(entry.incomingFrames.keys().next().value);
    frame = { chunks: new Array(totalChunks), received: 0, size: 0, createdAt: Date.now() };
    entry.incomingFrames.set(frameId, frame);
  }
  if (frame.chunks.length !== totalChunks || frame.chunks[chunkIndex]) return;
  frame.chunks[chunkIndex] = chunk;
  frame.received++;
  frame.size += chunk.byteLength;
  if (frame.size > maxFrameBytes) {
    entry.incomingFrames.delete(frameId);
    return;
  }
  for (const [id, pending] of entry.incomingFrames) if (Date.now() - pending.createdAt > 3000) entry.incomingFrames.delete(id);
  if (frame.received !== totalChunks) return;
  const jpeg = new Uint8Array(frame.size);
  let offset = 0;
  for (const part of frame.chunks) { jpeg.set(part, offset); offset += part.byteLength; }
  entry.incomingFrames.delete(frameId);
  createImageBitmap(new Blob([jpeg], { type: 'image/jpeg' })).then(bitmap => {
    if (!remoteSharingPeers.has(entry.peerId) || frameId <= entry.lastRenderedFrameId) { bitmap.close(); return; }
    entry.lastRenderedFrameId = frameId;
    entry.hasFallbackFrame = true;
    const selected = entry.peerId === selectedRemotePeerId;
    if (selected) {
      remoteCanvas.width = bitmap.width;
      remoteCanvas.height = bitmap.height;
      remoteCanvasContext.drawImage(bitmap, 0, 0);
    } else {
      renderRemoteTiles();
      if (entry.previewCanvas) {
        entry.previewCanvas.width = bitmap.width;
        entry.previewCanvas.height = bitmap.height;
        entry.previewCanvas.getContext('2d').drawImage(bitmap, 0, 0);
      }
    }
    bitmap.close();
    mediaDiagnostics.rendered++;
    entry.lastRemoteFrameAt = Date.now();
    if (fromRoomRelay) {
      entry.relayActive = true;
      entry.lastRelayFrameAt = entry.lastRemoteFrameAt;
    }
    if (selected) {
      lastRemoteFrameAt = entry.lastRemoteFrameAt;
      fallbackRequestCount = 0;
      fallbackSourceStatus = 'unknown';
      remoteFrameMode = true;
      updateShareView();
      watchForDirectVideoRecovery();
    } else {
      renderRemoteTiles();
    }
    updateMediaDiagnostics();
    if (selected) scheduleFallbackRequest();
  }).catch(error => {
    console.error('Falha ao decodificar quadro remoto:', error);
    mediaDiagnostics.lastError = `decodificacao: ${error.message || error}`;
    updateMediaDiagnostics();
    if (entry.frameChannel?.readyState === 'open') {
      try { entry.frameChannel.send('fallback:decodeerror'); } catch {}
    }
  });
}

function attachFrameChannel(entry, channel) {
  entry.frameChannel = channel;
  channel.binaryType = 'arraybuffer';
  channel.onopen = () => {
    updateMediaNotice();
    if (stream?.getVideoTracks().some(track => track.readyState === 'live')) startFallbackFrames();
    if (remoteSharing) scheduleFallbackRequest();
  };
  channel.onmessage = event => {
    if (typeof event.data === 'string') {
      if (event.data === 'fallback:start') {
        entry.fallbackRequested = true;
        const hasTrack = stream?.getVideoTracks().some(track => track.readyState === 'live');
        channel.send(!hasTrack ? 'fallback:missing' : screenVideo.videoWidth <= 0 ? 'fallback:waiting' : 'fallback:ready');
        startFallbackFrames();
      } else if (event.data === 'fallback:stop') {
        entry.fallbackRequested = false;
      }
      else if (['fallback:waiting', 'fallback:missing', 'fallback:ready', 'fallback:oversize', 'fallback:encodeerror', 'fallback:senderror', 'fallback:decodeerror'].includes(event.data)) {
        fallbackSourceStatus = event.data.slice('fallback:'.length);
        updateMediaNotice();
      }
    } else if (event.data instanceof ArrayBuffer && event.data.byteLength >= 8) {
      receiveFallbackPacket(entry, event.data);
    }
  };
  channel.onclose = () => { if (entry.frameChannel === channel) entry.frameChannel = null; };
}

function sendControlMessage(payload, targetPeerId = controlPeerId) {
  const channel = targetPeerId ? peerConnections.get(targetPeerId)?.controlChannel : null;
  if (!channel) return false;
  if (channel.readyState !== 'open') return false;
  channel.send(JSON.stringify(payload));
  return true;
}

function resetControlState(notifyPeer = false) {
  clearTimeout(controlRequestTimer);
  if (notifyPeer) {
    if (controlGrantedToPeer) sendControlMessage({ type: 'control:revoked' });
    if (controlGrantedByPeer || controlRequestPending) sendControlMessage({ type: 'control:stop' });
  }
  if (controlGrantedToPeer) window.enlaceApp?.revokeControl?.().catch(() => {});
  controlGrantedToPeer = false;
  controlGrantedByPeer = false;
  controlRequestPending = false;
  controlPromptOpen = false;
  controlPeerId = null;
  controlPromptPeerId = null;
  pressedRemoteKeys.clear();
  pressedRemoteButtons.clear();
  updateControlView();
}

function attachControlChannel(entry, channel) {
  entry.controlChannel = channel;
  channel.onmessage = async event => {
    if (typeof event.data !== 'string' || event.data.length > 2048) return;
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (!message || typeof message !== 'object' || Array.isArray(message) || typeof message.type !== 'string') return;
    if (message.type === 'control:request') {
      if (Date.now() - (entry.lastControlRequestAt || 0) < 3000) {
        if (channel.readyState === 'open') channel.send(JSON.stringify({ type: 'control:denied' }));
        return;
      }
      entry.lastControlRequestAt = Date.now();
      if (!stream?.getVideoTracks().some(track => track.readyState === 'live') || controlPromptOpen || controlGrantedToPeer || controlGrantedByPeer || controlRequestPending) {
        if (channel.readyState === 'open') channel.send(JSON.stringify({ type: 'control:denied' }));
        return;
      }
      controlPromptOpen = true;
      controlPromptPeerId = entry.peerId;
      const accepted = await window.enlaceApp?.requestControlConsent?.(entry.peerId.slice(0, 8)).catch(() => false);
      const promptStillActive = controlPromptOpen && controlPromptPeerId === entry.peerId;
      if (controlPromptPeerId === entry.peerId) {
        controlPromptOpen = false;
        controlPromptPeerId = null;
      }
      if (accepted && promptStillActive && stream?.getVideoTracks().some(track => track.readyState === 'live') && channel.readyState === 'open' && !controlGrantedToPeer && !controlGrantedByPeer) {
        controlPeerId = entry.peerId;
        controlGrantedToPeer = true;
        channel.send(JSON.stringify({ type: 'control:granted' }));
        toast('Controle remoto permitido. Use o botão desta sala para revogar.');
      } else {
        if (accepted) await window.enlaceApp?.revokeControl?.();
        if (channel.readyState === 'open') channel.send(JSON.stringify({ type: 'control:denied' }));
      }
      updateControlView();
    } else if (message.type === 'control:granted') {
      if (!controlRequestPending || controlPeerId !== entry.peerId) return;
      controlRequestPending = false;
      controlGrantedByPeer = true;
      clearTimeout(controlRequestTimer);
      toast('Pedido aprovado. Clique na tela compartilhada para controlar.');
      updateControlView();
    } else if (message.type === 'control:denied') {
      if (!controlRequestPending || controlPeerId !== entry.peerId) return;
      controlRequestPending = false;
      controlPeerId = null;
      clearTimeout(controlRequestTimer);
      toast('O pedido de controle foi recusado.');
      updateControlView();
    } else if (message.type === 'control:stop') {
      if (controlPeerId !== entry.peerId) return;
      controlGrantedByPeer = false;
      controlRequestPending = false;
      if (controlGrantedToPeer) {
        controlGrantedToPeer = false;
        await window.enlaceApp?.revokeControl?.();
        if (channel.readyState === 'open') channel.send(JSON.stringify({ type: 'control:revoked' }));
      }
      controlPeerId = null;
      pressedRemoteKeys.clear();
      pressedRemoteButtons.clear();
      updateControlView();
    } else if (message.type === 'control:revoked') {
      if (controlPeerId !== entry.peerId) return;
      controlGrantedByPeer = false;
      controlRequestPending = false;
      controlPeerId = null;
      clearTimeout(controlRequestTimer);
      pressedRemoteKeys.clear();
      pressedRemoteButtons.clear();
      toast('A pessoa encerrou a permissão de controle.');
      updateControlView();
    } else if (message.type === 'control:input' && controlGrantedToPeer && controlPeerId === entry.peerId && message.input) {
      window.enlaceApp?.sendRemoteInput?.(message.input).catch(() => {});
    }
  };
  channel.onclose = () => {
    if (entry.controlChannel === channel) entry.controlChannel = null;
    if (controlPeerId === entry.peerId) resetControlState();
  };
}

function sendSignal(to, signal) {
  if (signalSocket?.readyState === WebSocket.OPEN) {
    signalSocket.send(JSON.stringify({ type: 'signal', to, signal }));
  }
}

async function configureVideoSender(entry, track) {
  const sender = entry.transceiver.sender;
  await sender.replaceTrack(track);
  if (!track) return;
  const settings = mediaSettings.getScreenShareSettings(shareQuality);
  try {
    const parameters = sender.getParameters();
    if (parameters.encodings?.length) {
      parameters.encodings[0].maxFramerate = settings.maxFramerate;
      parameters.encodings[0].maxBitrate = settings.maxBitrate;
      parameters.encodings[0].priority = 'high';
    }
    parameters.degradationPreference = 'maintain-resolution';
    await sender.setParameters(parameters);
  } catch (error) {
    console.debug('Nao foi possivel aplicar o perfil de qualidade neste sender:', error);
  }
}

async function replaceLocalTracks(entry, videoTrack, audioTrack) {
  const failures = [];
  for (const [mediaType, replace] of [
    ['vídeo', () => configureVideoSender(entry, videoTrack)],
    ['áudio', () => entry.audioTransceiver.sender.replaceTrack(audioTrack)]
  ]) {
    try {
      await replace();
    } catch (error) {
      console.error(`Falha ao enviar ${mediaType} para ${entry.peerId.slice(0, 8)}:`, error);
      mediaDiagnostics.lastError = `${mediaType} sender ${entry.peerId.slice(0, 8)}: ${error.message || error}`;
      failures.push({ peerId: entry.peerId, mediaType });
    }
  }
  if (failures.length) updateMediaDiagnostics();
  return failures;
}

async function createPeerConnection(remotePeerId) {
  await networkInfoPromise;
  if (peerConnections.has(remotePeerId)) return peerConnections.get(remotePeerId);
  const connection = new RTCPeerConnection({
    iceServers: networkInfo.iceServers
  });
  const transceiver = connection.addTransceiver('video', {
    direction: 'sendrecv',
    sendEncodings: [{ maxFramerate: 30, priority: 'high' }]
  });
  const audioTransceiver = connection.addTransceiver('audio', { direction: 'sendrecv' });
  const entry = {
    peerId: remotePeerId,
    connection,
    transceiver,
    audioTransceiver,
    pendingCandidates: [],
    signalChain: Promise.resolve(),
    polite: Boolean(peerId && peerId.localeCompare(remotePeerId) > 0),
    makingOffer: false,
    isSettingRemoteAnswerPending: false,
    ignoreOffer: false,
    needsNegotiation: false,
    directVideoActive: false,
    lastRemoteFrameAt: 0,
    lastRenderedFrameId: 0
  };
  peerConnections.set(remotePeerId, entry);
  if (remoteSharingPeers.has(remotePeerId) && !selectedRemotePeerId) ensureSelectedRemotePeer();
  connection.ondatachannel = event => {
    if (event.channel.label === 'screen-frame-fallback') attachFrameChannel(entry, event.channel);
    else if (event.channel.label === 'remote-control') attachControlChannel(entry, event.channel);
  };
  connection.onicecandidate = event => {
    if (event.candidate) sendSignal(remotePeerId, { type: 'candidate', candidate: event.candidate });
  };
  connection.ontrack = event => {
    entry.remoteStream ||= new MediaStream();
    for (const incomingTrack of [...event.streams.flatMap(mediaStream => mediaStream.getTracks()), event.track]) {
      if (!entry.remoteStream.getTracks().includes(incomingTrack)) entry.remoteStream.addTrack(incomingTrack);
    }
    event.track.addEventListener('ended', updateRemoteAudioControl, { once: true });
    event.track.addEventListener('mute', updateRemoteAudioControl);
    event.track.addEventListener('unmute', updateRemoteAudioControl);
    if (selectedRemotePeerId === remotePeerId || (!selectedRemotePeerId && remoteSharingPeers.has(remotePeerId))) {
      selectRemotePeer(remotePeerId);
    }
    updateRemoteAudioControl();
    updateShareView();
  };
  connection.onconnectionstatechange = () => {
    if (connection.connectionState === 'failed') {
      toast('Não foi possível conectar os vídeos. Verifique a rede e o firewall.');
    }
    updateMediaNotice();
  };
  connection.oniceconnectionstatechange = updateMediaNotice;
  if (stream) {
    const failures = await replaceLocalTracks(entry, stream.getVideoTracks()[0] || null, stream.getAudioTracks()[0] || null);
    if (failures.length) {
      toast(`Não foi possível enviar ${failures.map(failure => failure.mediaType).join(' e ')} para ${remotePeerId.slice(0, 8)}.`);
    }
  }
  return entry;
}

async function startPeerNegotiation(remotePeerId) {
  const entry = await createPeerConnection(remotePeerId);
  if (!entry.frameChannel) {
    const channel = entry.connection.createDataChannel('screen-frame-fallback');
    attachFrameChannel(entry, channel);
  }
  if (!entry.controlChannel) {
    const channel = entry.connection.createDataChannel('remote-control');
    attachControlChannel(entry, channel);
  }
  await negotiatePeer(entry);
}

async function negotiatePeer(entry) {
  const connection = entry.connection;
  if (entry.makingOffer || connection.signalingState !== 'stable') {
    entry.needsNegotiation = true;
    return;
  }
  entry.needsNegotiation = false;
  entry.makingOffer = true;
  try {
    const offer = await connection.createOffer();
    await connection.setLocalDescription(offer);
    sendSignal(entry.peerId, { type: 'description', description: connection.localDescription });
  } finally {
    entry.makingOffer = false;
  }
}

async function handlePeerSignal(remotePeerId, signal) {
  const entry = await createPeerConnection(remotePeerId);
  const operation = entry.signalChain.catch(() => {}).then(() => processPeerSignal(entry, signal));
  entry.signalChain = operation.catch(() => {});
  return operation;
}

async function processPeerSignal(entry, signal) {
  const remotePeerId = entry.peerId;
  const connection = entry.connection;
  if (signal.type === 'description') {
    const description = signal.description;
    const readyForOffer = !entry.makingOffer &&
      (connection.signalingState === 'stable' || entry.isSettingRemoteAnswerPending);
    const offerCollision = description.type === 'offer' && !readyForOffer;
    entry.ignoreOffer = !entry.polite && offerCollision;
    if (entry.ignoreOffer) return;
    if (offerCollision) await connection.setLocalDescription({ type: 'rollback' });
    entry.isSettingRemoteAnswerPending = description.type === 'answer';
    await connection.setRemoteDescription(description);
    entry.isSettingRemoteAnswerPending = false;
    entry.ignoreOffer = false;
    for (const candidate of entry.pendingCandidates.splice(0)) await connection.addIceCandidate(candidate);
    if (description.type === 'offer') {
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      sendSignal(remotePeerId, { type: 'description', description: connection.localDescription });
    }
    if (entry.needsNegotiation && connection.signalingState === 'stable') await negotiatePeer(entry);
  } else if (signal.type === 'candidate') {
    if (entry.ignoreOffer) return;
    if (connection.remoteDescription) await connection.addIceCandidate(signal.candidate);
    else entry.pendingCandidates.push(signal.candidate);
  }
}

function onSignalMessage(message) {
  if (message.type === 'room-closed') {
    toast('O anfitrião encerrou a sala.');
    backHome();
  } else if (message.type === 'kicked') {
    toast('O anfitrião removeu você da sala.');
    backHome();
  } else if (message.type === 'protocol-error') {
    toast(message.reason === 'rate-limit'
      ? 'O servidor encerrou a conexão por excesso de mensagens.'
      : 'O servidor recusou uma mensagem inválida.');
    backHome();
  } else if (message.type === 'peer-joined') {
    roomPeers.add(message.peerId);
    renderParticipants();
    createPeerConnection(message.peerId).catch(() => toast('Não foi possível preparar o vídeo deste participante.'));
    if (peerId && peerId.localeCompare(message.peerId) < 0) startPeerNegotiation(message.peerId).catch(() => toast('Não foi possível iniciar a conexão de vídeo.'));
  } else if (message.type === 'peer-left') {
    roomPeers.delete(message.peerId);
    remoteSharingPeers.delete(message.peerId);
    remoteSharing = remoteSharingPeers.size > 0;
    if (controlPeerId === message.peerId) resetControlState();
    const entry = peerConnections.get(message.peerId);
    entry?.connection.close();
    if (entry) removeRemotePreview(entry);
    peerConnections.delete(message.peerId);
    remoteSharing = remoteSharingPeers.size > 0;
    if (remoteSharing) {
      if (selectedRemotePeerId === message.peerId) selectedRemotePeerId = null;
      ensureSelectedRemotePeer();
      if (!lastRemoteFrameAt) scheduleFallbackRequest();
    } else {
      ensureSelectedRemotePeer();
      remoteDirectVideoActive = false;
      lastRemoteFrameAt = 0;
      fallbackRequestCount = 0;
      fallbackSourceStatus = 'unknown';
      clearTimeout(fallbackRequestTimer);
    }
    if (!stream) stopFallbackFrames();
    renderParticipants();
    updateShareView();
  } else if (message.type === 'signal') {
    handlePeerSignal(message.from, message.signal).catch(() => toast('A negociação do vídeo falhou. Tente entrar novamente na sala.'));
  } else if (message.type === 'sharing-state') {
    const entry = peerConnections.get(message.peerId);
    if (entry) entry.remoteQuality = message.quality === '1080p' ? '1080p' : 'standard';
    if (message.active) remoteSharingPeers.add(message.peerId);
    else remoteSharingPeers.delete(message.peerId);
    if (entry) {
      entry.hasFallbackFrame = false;
      if (entry.previewCanvas) {
        entry.previewCanvas.width = 0;
        entry.previewCanvas.height = 0;
      }
    }
    if (!message.active && controlPeerId === message.peerId) resetControlState();
    remoteSharing = remoteSharingPeers.size > 0;
    if (remoteSharing) {
      if (!selectedRemotePeerId || !remoteSharingPeers.has(selectedRemotePeerId)) {
        if (entry) {
          entry.lastRenderedFrameId = 0;
          entry.incomingFrames?.clear();
        }
        selectedRemotePeerId = null;
        ensureSelectedRemotePeer();
        lastRemoteFrameAt = 0;
        remoteDirectVideoActive = false;
        fallbackRequestCount = 0;
        fallbackSourceStatus = 'unknown';
      }
      if (entry) {
        entry.directVideoActive = false;
        entry.lastRemoteFrameAt = 0;
        entry.relayActive = false;
        entry.lastRelayFrameAt = 0;
      }
      if (selectedRemotePeerId === message.peerId) selectRemotePeer(message.peerId);
      scheduleFallbackRequest();
    } else {
      if (selectedRemotePeerId === message.peerId) selectedRemotePeerId = null;
      ensureSelectedRemotePeer();
    }
    if (!remoteSharing) {
      clearTimeout(fallbackRequestTimer);
      if (entry) {
        entry.lastRenderedFrameId = 0;
        entry.incomingFrames?.clear();
      }
      remoteFrameMode = false;
      remoteDirectVideoActive = false;
      lastRemoteFrameAt = 0;
      fallbackRequestCount = 0;
      fallbackSourceStatus = 'unknown';
      remoteCanvas.width = 0;
      remoteCanvas.height = 0;
    }
    renderParticipants();
    updateShareView();
  }
}

function receiveRelayedFrame(relayPacket) {
  if (relayPacket.byteLength < 44) return;
  const bytes = new Uint8Array(relayPacket);
  if (bytes[0] !== 69 || bytes[1] !== 78 || bytes[2] !== 76 || bytes[3] !== 49) return;
  const sourcePeerId = String.fromCharCode(...bytes.subarray(4, 40));
  const frameId = new DataView(relayPacket).getUint32(40);
  const jpeg = bytes.subarray(44);
  receiveRelayedJpeg(sourcePeerId, frameId, jpeg);
}

function receiveRelayedJpeg(sourcePeerId, frameId, jpeg, quality = 'standard') {
  mediaDiagnostics.relayReceived++;
  const maxFrameBytes = quality === '1080p' ? 350_000 : 56_000;
  if (!remoteSharingPeers.has(sourcePeerId) || !jpeg.byteLength || jpeg.byteLength > maxFrameBytes) {
    mediaDiagnostics.rejected++;
    mediaDiagnostics.lastError = `relay filtrado; origem=${sourcePeerId.slice(0, 8)} ativa=${remoteSharingPeers.has(sourcePeerId)} tamanho=${jpeg.byteLength}`;
    updateMediaDiagnostics();
    return;
  }
  const entry = peerConnections.get(sourcePeerId);
  if (!entry) {
    mediaDiagnostics.rejected++;
    mediaDiagnostics.lastError = `conexao remota nao encontrada: ${sourcePeerId.slice(0, 8)}`;
    updateMediaDiagnostics();
    return;
  }
  // Stop stale fallback frames from switching the view back to the canvas
  // after fresh WebRTC video has recovered.
  if (entry.directVideoActive && Date.now() - entry.lastRemoteFrameAt < 2200) return;
  entry.remoteQuality = quality === '1080p' ? '1080p' : 'standard';
  const packet = new ArrayBuffer(8 + jpeg.byteLength);
  const view = new DataView(packet);
  view.setUint32(0, frameId);
  view.setUint16(4, 0);
  view.setUint16(6, 1);
  new Uint8Array(packet, 8).set(jpeg);
  receiveFallbackPacket(entry, packet, true);
}

function connectToRoom(code, mode, address) {
  if (signalSocket) backHome();
  let endpoint;
  try {
    endpoint = new URL(/^wss?:\/\//i.test(address.trim()) ? address.trim() : `ws://${address.trim()}`);
    if (!['ws:', 'wss:'].includes(endpoint.protocol) || !endpoint.hostname || endpoint.username || endpoint.password) {
      throw new Error('Unsupported signaling URL');
    }
    if (!endpoint.port) endpoint.port = endpoint.protocol === 'wss:' ? '443' : String(networkInfo.port);
  } catch {
    toast('Informe um IP ou uma URL ws:// ou wss:// válida.');
    return;
  }
  const usesTls = endpoint.protocol === 'wss:';
  const url = endpoint.toString();
  let socket;
  try { socket = new WebSocket(url); } catch { toast('Informe um endereço válido do anfitrião.'); return; }
  signalSocket = socket;
  socket.binaryType = 'arraybuffer';
  let completed = false;
  const timeout = setTimeout(() => {
    if (!completed) {
      completed = true;
      socket.close();
      signalSocket = null;
      toast('Não consegui alcançar o anfitrião. Confira o IP e o firewall da rede.');
    }
  }, 8000);
  socket.onopen = () => socket.send(JSON.stringify({ type: mode, roomCode: code }));
  socket.onmessage = event => {
    if (event.data instanceof ArrayBuffer) {
      receiveRelayedFrame(event.data);
      return;
    }
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message.type === 'screen-frame-ack') {
      if (message.accepted) {
        mediaDiagnostics.serverAccepted++;
        mediaDiagnostics.serverForwarded += message.forwarded || 0;
        mediaDiagnostics.lastError = message.forwarded ? 'nenhum' : 'servidor aceitou, mas nao encaminhou a nenhum participante';
      } else {
        mediaDiagnostics.lastError = `servidor recusou quadro: ${message.reason || 'motivo desconhecido'}`;
      }
      updateMediaDiagnostics();
      return;
    }
    if (message.type === 'screen-frame') {
      try {
        const binary = atob(message.data);
        const jpeg = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index++) jpeg[index] = binary.charCodeAt(index);
        receiveRelayedJpeg(message.peerId, message.frameId, jpeg, message.quality);
      } catch (error) {
        console.error('Falha ao decodificar quadro retransmitido:', error);
      }
      return;
    }
    if (message.type === 'joined') {
      if (completed) return;
      completed = true;
      clearTimeout(timeout);
      peerId = message.peerId;
      roomHostPeerId = message.hostPeerId;
      signalUsesTls = usesTls;
      updateTransportSecurityNotice();
      roomPeers = new Set(message.peers);
      Object.assign(mediaDiagnostics, { encoded: 0, rtcChunksSent: 0, relaySent: 0, serverAccepted: 0, serverForwarded: 0, relayReceived: 0, rendered: 0, rejected: 0, lastError: 'nenhum' });
      remoteSharing = Boolean(message.sharingPeers?.length);
      remoteSharingPeers = new Set(message.sharingPeers || []);
      remoteDirectVideoActive = false;
      lastRemoteFrameAt = 0;
      fallbackRequestCount = 0;
      fallbackSourceStatus = 'unknown';
      if (!rooms.includes(code)) {
        rooms.unshift(code);
        renderRooms();
      }
      for (const remotePeerId of roomPeers) {
        createPeerConnection(remotePeerId).catch(() => toast('Não foi possível preparar o vídeo deste participante.'));
        const remoteEntry = peerConnections.get(remotePeerId);
        if (remoteEntry) remoteEntry.remoteQuality = message.sharingQualities?.[remotePeerId] === '1080p' ? '1080p' : 'standard';
        if (peerId.localeCompare(remotePeerId) < 0) startPeerNegotiation(remotePeerId).catch(() => toast('Não foi possível iniciar a conexão de vídeo.'));
      }
      showRoom(code, mode === 'create');
      if (remoteSharing) scheduleFallbackRequest();
      toast('Conectado à sala.');
    } else if (message.type === 'room-error') {
      if (!completed) {
        completed = true;
        clearTimeout(timeout);
        socket.close();
        signalSocket = null;
        const errors = { 'not-found': 'Não encontrei essa sala nesse anfitrião.', exists: 'Esse código de sala já está em uso.', full: 'A sala já está cheia.', invalid: 'O código da sala é inválido.' };
        toast(errors[message.reason] || 'Não foi possível entrar na sala.');
      }
    } else if (message.type === 'protocol-error') {
      const wasInRoom = Boolean(activeRoom);
      completed = true;
      clearTimeout(timeout);
      signalSocket = null;
      socket.close();
      if (wasInRoom) backHome();
      toast(message.reason === 'rate-limit'
        ? 'O servidor encerrou a conexão por excesso de mensagens.'
        : 'O servidor recusou uma mensagem inválida.');
    } else if (completed) onSignalMessage(message);
  };
  socket.onerror = () => {
    if (!completed) {
      completed = true;
      clearTimeout(timeout);
      signalSocket = null;
      toast('Não consegui conectar ao servidor informado. Confira o endereço e a rede.');
    }
  };
  socket.onclose = () => {
    clearTimeout(timeout);
    if (signalSocket === socket) {
      signalSocket = null;
      if (activeRoom) toast('A conexão com a sala foi encerrada.');
    }
  };
}

function stopShare(status = 'Compartilhamento encerrado', notifyPeer = true) {
  const previousStream = stream;
  if (controlGrantedToPeer) {
    sendControlMessage({ type: 'control:revoked' });
    controlGrantedToPeer = false;
    controlPeerId = null;
    window.enlaceApp?.revokeControl?.().catch(() => {});
  }
  window.enlaceApp?.setScreenSharing?.(false).catch(() => {});
  stream = null;
  stopFallbackFrames();
  if (previousStream) previousStream.getTracks().forEach(track => track.stop());
  screenVideo.srcObject = null;
  if (notifyPeer && signalSocket?.readyState === WebSocket.OPEN) {
    signalSocket.send(JSON.stringify({ type: 'sharing-state', active: false }));
  }
  for (const entry of peerConnections.values()) entry.transceiver.sender.replaceTrack(null).catch(() => {});
  for (const entry of peerConnections.values()) entry.audioTransceiver.sender.replaceTrack(null).catch(() => {});
  updateShareView();
  if (status !== 'Aguardando compartilhamento') document.querySelector('#screenStatus').textContent = status;
}

document.querySelector('#createRoom').addEventListener('click', () => {
  const code = newCode();
  connectToRoom(code, 'create', '127.0.0.1');
});

document.querySelector('#joinRoom').addEventListener('click', () => {
  const code = roomCodeInput.value.trim().toUpperCase();
  if (!/^[A-Z]{3}[0-9]{4}$/.test(code)) {
    toast('Digite um código no formato ABC1234.');
    roomCodeInput.focus();
    return;
  }
  const serverAddress = document.querySelector('#serverAddress').value.trim();
  if (!serverAddress) {
    toast('Informe o endereço do anfitrião que aparece na sala dele.');
    document.querySelector('#serverAddress').focus();
    return;
  }
  connectToRoom(code, 'join', serverAddress);
});
roomCodeInput.addEventListener('keydown', event => { if(event.key === 'Enter') document.querySelector('#joinRoom').click(); });
roomCodeInput.addEventListener('input', () => { roomCodeInput.value = roomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g,''); });
document.querySelector('#serverAddress').addEventListener('keydown', event => { if (event.key === 'Enter') document.querySelector('#joinRoom').click(); });

document.querySelector('#copyCode').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(activeRoom); toast('Código copiado.'); }
  catch { toast(`Código da sala: ${activeRoom}`); }
});
document.querySelector('#copyServerAddress').addEventListener('click', async () => {
  const address = networkInfo.addresses[0]?.address;
  if (!address) return toast('Não encontrei um IP de rede neste computador.');
  try { await navigator.clipboard.writeText(`${address}:${networkInfo.port}`); toast('Endereço do anfitrião copiado.'); }
  catch { toast(`Endereço do anfitrião: ${address}:${networkInfo.port}`); }
});
document.querySelector('#roomServerAddresses').addEventListener('click', async event => {
  const chip = event.target.closest('button[data-address]');
  if (!chip) return;
  const address = `${chip.dataset.address}:${networkInfo.port}`;
  try { await navigator.clipboard.writeText(address); toast('Endereço copiado.'); }
  catch { toast(address); }
});
document.querySelector('#inviteCopy').addEventListener('click', async () => {
  const address = networkInfo.addresses[0]?.address;
  const invite = `Código da sala: ${activeRoom}\nEndereço do anfitrião: ${address ? `${address}:${networkInfo.port}` : 'consulte o Enlace no computador anfitrião'}`;
  try { await navigator.clipboard.writeText(invite); toast('Código e endereço copiados.'); }
  catch { toast(invite.replace('\n', ' · ')); }
});
document.querySelector('#leaveRoom').addEventListener('click', backHome);
document.querySelector('#clearRooms').addEventListener('click', () => { rooms.length = 0; renderRooms(); toast('Lista de salas limpa.'); });

async function toggleStageFullscreen() {
  try {
    if (document.fullscreenElement === stage) await document.exitFullscreen();
    else await stage.requestFullscreen({ navigationUI: 'hide' });
  } catch (error) {
    console.error('Nao foi possivel alternar tela cheia:', error);
    toast('Nao foi possivel abrir a transmissao em tela cheia.');
  }
}

stageFullscreenButton.addEventListener('click', toggleStageFullscreen);
stageFullscreenExitButton.addEventListener('click', toggleStageFullscreen);
document.addEventListener('fullscreenchange', () => {
  const isFullscreen = document.fullscreenElement === stage;
  stage.classList.toggle('is-fullscreen', isFullscreen);
  stageFullscreenExitButton.hidden = !isFullscreen;
  stageFullscreenButton.textContent = isFullscreen ? '⛶ Sair da tela cheia' : '⛶ Tela cheia';
  stageFullscreenButton.title = isFullscreen ? 'Sair da tela cheia' : 'Expandir a transmissao';
  stageFullscreenButton.setAttribute('aria-label', stageFullscreenButton.title);
});

function selectShareQuality() {
  const dialog = document.querySelector('#shareQualityDialog');
  return new Promise(resolve => {
    const finish = quality => {
      dialog.close();
      dialog.removeEventListener('cancel', cancel);
      resolve(quality);
    };
    const cancel = event => { event.preventDefault(); finish(null); };
    dialog.addEventListener('cancel', cancel, { once: true });
    document.querySelector('#qualityStandard').onclick = () => finish({ quality: 'standard', includeAudio: document.querySelector('#includeSystemAudio').checked });
    document.querySelector('#quality1080p').onclick = () => finish({ quality: '1080p', includeAudio: document.querySelector('#includeSystemAudio').checked });
    document.querySelector('#cancelShareQuality').onclick = () => finish(null);
    document.querySelector('#cancelShareQualityButton').onclick = () => finish(null);
    dialog.showModal();
  });
}

async function chooseAndShareScreen(askQuality = true) {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    toast('Compartilhamento de tela indisponível neste navegador.');
    return;
  }
  if (askQuality) {
    const selectedQuality = await selectShareQuality();
    if (!selectedQuality) return;
    shareQuality = selectedQuality.quality;
    shareSystemAudio = selectedQuality.includeAudio;
  }
  const previousStream = stream;
  try {
    const settings = mediaSettings.getScreenShareSettings(shareQuality);
    const nextStream = await navigator.mediaDevices.getDisplayMedia({ video: settings.video, audio: shareSystemAudio });
    const videoTrack = nextStream.getVideoTracks()[0];
    if (!videoTrack) {
      nextStream.getTracks().forEach(track => track.stop());
      return;
    }

    videoTrack.contentHint = 'detail';
    stream = nextStream;
    const audioTrack = nextStream.getAudioTracks()[0] || null;
    await window.enlaceApp?.setScreenSharing?.(true);
    screenVideo.srcObject = nextStream;
    await screenVideo.play().catch(() => {});
    const failures = (await Promise.all([...peerConnections.values()].map(async entry => {
      const trackFailures = await replaceLocalTracks(entry, videoTrack, audioTrack);
      try {
        await negotiatePeer(entry);
      } catch (error) {
        mediaDiagnostics.lastError = `negociacao ${entry.peerId.slice(0, 8)}: ${error.message || error}`;
        updateMediaDiagnostics();
      }
      return trackFailures;
    }))).flat();
    if (failures.length) {
      const recipients = [...new Set(failures.map(failure => failure.peerId.slice(0, 8)))];
      const mediaTypes = [...new Set(failures.map(failure => failure.mediaType))].join(' e ');
      toast(`A transmissão começou, mas ${mediaTypes} não pôde ser enviado para ${recipients.join(', ')}.`);
    }
    if (shareSystemAudio && !audioTrack) toast('A tela será transmitida sem áudio: não foi possível capturar o som do sistema.');
    startFallbackFrames();
    if (signalSocket?.readyState === WebSocket.OPEN) {
      signalSocket.send(JSON.stringify({ type: 'sharing-state', active: true, quality: shareQuality }));
    }
    updateShareView();
    videoTrack.addEventListener('ended', () => {
      if (stream === nextStream) stopShare('Compartilhamento encerrado');
    }, {once:true});
    if (previousStream) previousStream.getTracks().forEach(track => track.stop());
  } catch (error) {
    if (error.name !== 'NotAllowedError') toast('Não foi possível iniciar o compartilhamento.');
  }
}

document.querySelector('#shareScreen').addEventListener('click', () => chooseAndShareScreen());
document.querySelector('#switchScreen').addEventListener('click', () => chooseAndShareScreen(false));
document.querySelector('#stopShare').addEventListener('click', () => stopShare());


function keyCodeFromEvent(event) {
  const code = event.code;
  if (/^Key[A-Z]$/.test(code)) return code.charCodeAt(3);
  if (/^Digit[0-9]$/.test(code)) return code.charCodeAt(5);
  if (/^Numpad[0-9]$/.test(code)) return 0x60 + Number(code.at(-1));
  if (/^F([1-9]|1[0-2])$/.test(code)) return 0x6F + Number(code.slice(1));
  const keys = {
    Enter:0x0D, Escape:0x1B, Backspace:0x08, Tab:0x09, Space:0x20,
    ShiftLeft:0xA0, ShiftRight:0xA1, ControlLeft:0xA2, ControlRight:0xA3,
    AltLeft:0xA4, AltRight:0xA5, ArrowLeft:0x25, ArrowUp:0x26, ArrowRight:0x27, ArrowDown:0x28,
    Home:0x24, End:0x23, PageUp:0x21, PageDown:0x22, Insert:0x2D, Delete:0x2E,
    CapsLock:0x14, Pause:0x13, PrintScreen:0x2C, NumLock:0x90, ScrollLock:0x91,
    Semicolon:0xBA, Equal:0xBB, Comma:0xBC, Minus:0xBD, Period:0xBE, Slash:0xBF,
    Backquote:0xC0, BracketLeft:0xDB, Backslash:0xDC, BracketRight:0xDD, Quote:0xDE,
    NumpadMultiply:0x6A, NumpadAdd:0x6B, NumpadSubtract:0x6D, NumpadDecimal:0x6E, NumpadDivide:0x6F
  };
  return keys[code] || 0;
}

function sendRemoteInput(input) {
  return controlGrantedByPeer && sendControlMessage({ type: 'control:input', input });
}

function remoteMediaCoordinates(event) {
  const target = event.currentTarget;
  const width = target === remoteCanvas ? remoteCanvas.width : remoteVideo.videoWidth;
  const height = target === remoteCanvas ? remoteCanvas.height : remoteVideo.videoHeight;
  if (!width || !height) return null;
  const rect = target.getBoundingClientRect();
  const scale = Math.min(rect.width / width, rect.height / height);
  const drawnWidth = width * scale;
  const drawnHeight = height * scale;
  const left = rect.left + (rect.width - drawnWidth) / 2;
  const top = rect.top + (rect.height - drawnHeight) / 2;
  const x = (event.clientX - left) / drawnWidth;
  const y = (event.clientY - top) / drawnHeight;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}

function bindRemoteControlSurface(surface) {
  surface.addEventListener('pointermove', event => {
    if (!controlGrantedByPeer || Date.now() - lastPointerSentAt < 25) return;
    const position = remoteMediaCoordinates(event);
    if (!position) return;
    lastPointerSentAt = Date.now();
    sendRemoteInput({ type: 'move', ...position });
  });
  surface.addEventListener('pointerdown', event => {
    if (!controlGrantedByPeer) return;
    const position = remoteMediaCoordinates(event);
    if (!position) return;
    const button = ['left', 'middle', 'right'][event.button];
    if (!button) return;
    event.preventDefault();
    surface.focus({ preventScroll: true });
    try { surface.setPointerCapture(event.pointerId); } catch {}
    sendRemoteInput({ type: 'move', ...position });
    pressedRemoteButtons.add(button);
    sendRemoteInput({ type: 'buttonDown', button });
  });
  const releasePointer = event => {
    if (!controlGrantedByPeer) return;
    const button = ['left', 'middle', 'right'][event.button];
    if (button && pressedRemoteButtons.delete(button)) sendRemoteInput({ type: 'buttonUp', button });
  };
  surface.addEventListener('pointerup', releasePointer);
  surface.addEventListener('pointercancel', () => {
    for (const button of pressedRemoteButtons) sendRemoteInput({ type: 'buttonUp', button });
    pressedRemoteButtons.clear();
  });
  surface.addEventListener('contextmenu', event => { if (controlGrantedByPeer) event.preventDefault(); });
  surface.addEventListener('wheel', event => {
    if (!controlGrantedByPeer) return;
    event.preventDefault();
    sendRemoteInput({ type: 'wheel', delta: Math.round(-event.deltaY * 1.2) });
  }, { passive: false });
  surface.addEventListener('keydown', event => {
    if (!controlGrantedByPeer) return;
    const key = keyCodeFromEvent(event);
    if (!key) return;
    event.preventDefault();
    const dangerousShortcut = (key === 0x73 && event.altKey) ||
      (key === 0x2E && event.ctrlKey && event.altKey) ||
      (key === 0x1B && event.ctrlKey && event.shiftKey);
    if (dangerousShortcut) {
      for (const pressedKey of pressedRemoteKeys) sendRemoteInput({ type: 'keyUp', key: pressedKey });
      pressedRemoteKeys.clear();
      return;
    }
    if (event.repeat || pressedRemoteKeys.has(key)) return;
    pressedRemoteKeys.add(key);
    sendRemoteInput({ type: 'keyDown', key });
  });
  surface.addEventListener('keyup', event => {
    if (!controlGrantedByPeer) return;
    const key = keyCodeFromEvent(event);
    if (!key) return;
    event.preventDefault();
    if (pressedRemoteKeys.delete(key)) sendRemoteInput({ type: 'keyUp', key });
  });
  surface.addEventListener('blur', () => {
    for (const key of pressedRemoteKeys) sendRemoteInput({ type: 'keyUp', key });
    for (const button of pressedRemoteButtons) sendRemoteInput({ type: 'buttonUp', button });
    pressedRemoteKeys.clear();
    pressedRemoteButtons.clear();
  });
}

bindRemoteControlSurface(remoteVideo);
bindRemoteControlSurface(remoteCanvas);

function handleControlButton() {
  if (controlGrantedByPeer) {
    sendControlMessage({ type: 'control:stop' });
    controlGrantedByPeer = false;
    controlPeerId = null;
    pressedRemoteKeys.clear();
    pressedRemoteButtons.clear();
    toast('Controle remoto encerrado.');
  } else if (controlGrantedToPeer) {
    sendControlMessage({ type: 'control:revoked' });
    controlGrantedToPeer = false;
    controlPeerId = null;
    window.enlaceApp?.revokeControl?.().catch(() => {});
    toast('Permissão de controle revogada.');
  } else if (remoteSharing) {
    controlPeerId = selectedRemotePeerId || remoteSharingPeers.values().next().value || null;
    if (sendControlMessage({ type: 'control:request' })) {
      controlRequestPending = true;
      controlRequestTimer = setTimeout(() => {
        controlRequestPending = false;
        controlPeerId = null;
        updateControlView();
        toast('O pedido de controle expirou. Tente novamente.');
      }, 30000);
      toast('Pedido enviado para aprovação.');
    } else {
      controlPeerId = null;
      toast('O canal de controle ainda está conectando. Tente novamente.');
    }
  }
  updateControlView();
}

document.querySelector('#toggleControl').addEventListener('click', handleControlButton);

function openInfo() { dialog.showModal(); }
document.querySelector('#helpButton').addEventListener('click', openInfo);
document.querySelector('#learnMore').addEventListener('click', openInfo);
document.querySelector('#closeDialog').addEventListener('click', () => dialog.close());
document.querySelector('#dialogOk').addEventListener('click', () => dialog.close());
const updateDialog = document.querySelector('#updateDialog');
const updateAction = document.querySelector('#updateAction');
const updateHeading = document.querySelector('#updateHeading');
const updateMessage = document.querySelector('#updateMessage');
const updateProgress = document.querySelector('#updateProgress');
let updateState = 'idle';

window.enlaceApp?.getVersion?.().then(version => {
  if (version) document.querySelector('#appVersion').textContent = version;
}).catch(error => console.error('Não foi possível carregar a versão do Enlace:', error));

function setUpdateView(heading, message, buttonText, state, showProgress = false) {
  updateHeading.textContent = heading;
  updateMessage.textContent = message;
  updateAction.textContent = buttonText;
  updateAction.disabled = false;
  updateState = state;
  updateProgress.hidden = !showProgress;
}

document.querySelector('#updateButton').addEventListener('click', async () => {
  const version = await window.enlaceApp?.getVersion?.();
  if (version) document.querySelector('#appVersion').textContent = version;
  document.querySelector('#updateProgressBar').style.width = '0%';
  document.querySelector('#updateProgressText').textContent = '0%';
  setUpdateView('Verificar atualizações', 'Confira se há uma versão nova. Se houver, você poderá baixá-la e instalá-la por aqui.', 'Verificar atualizações', 'idle');
  updateDialog.showModal();
});

updateAction.addEventListener('click', async () => {
  if (updateState === 'idle') {
    setUpdateView('Verificando…', 'Consultando as versões publicadas no GitHub.', 'Verificando…', 'checking');
    updateAction.disabled = true;
    const result = await window.enlaceApp?.checkForUpdates?.();
    if (!result || result.status === 'development') {
      setUpdateView('Busca indisponível', 'A verificação funciona depois que a versão com atualizador estiver instalada.', 'Fechar', 'close');
    } else if (result.status === 'available') {
      setUpdateView('Nova versão disponível', `A versão ${result.version} está pronta para baixar.`, 'Baixar atualização', 'available');
    } else if (result.status === 'current') {
      setUpdateView('Você está atualizado', `A versão ${result.version} já é a mais recente publicada.`, 'Fechar', 'close');
    } else {
      setUpdateView('Não foi possível verificar', 'Confirme sua conexão e se o repositório de atualizações está público. Tente novamente mais tarde.', 'Tentar novamente', 'idle');
    }
  } else if (updateState === 'available') {
    setUpdateView('Baixando atualização…', 'O aplicativo continuará disponível enquanto o download é feito.', 'Baixando…', 'downloading', true);
    updateAction.disabled = true;
    const result = await window.enlaceApp?.downloadUpdate?.();
    if (result?.status === 'error') {
      setUpdateView('Falha no download', 'Não foi possível baixar a atualização. Verifique sua conexão e tente novamente.', 'Verificar novamente', 'idle');
    }
  } else if (updateState === 'downloaded') {
    await window.enlaceApp?.installUpdate?.();
  } else if (updateState === 'close') {
    updateDialog.close();
  }
});

window.enlaceApp?.onUpdateEvent?.(event => {
  if (event.type === 'progress') {
    document.querySelector('#updateProgressBar').style.width = `${event.percent}%`;
    document.querySelector('#updateProgressText').textContent = `${event.percent}%`;
  } else if (event.type === 'downloaded') {
    setUpdateView('Atualização baixada', `A versão ${event.version} está pronta. Reinicie o Enlace para concluir a instalação.`, 'Reiniciar e atualizar', 'downloaded');
  } else if (event.type === 'error' && updateState !== 'idle') {
    setUpdateView('Erro na atualização', 'Não foi possível concluir esta operação. Tente novamente mais tarde.', 'Tentar novamente', 'idle');
  }
});
document.querySelector('#closeUpdateDialog').addEventListener('click', () => updateDialog.close());
document.querySelector('#navRecent').addEventListener('click', () => document.querySelector('#roomList').scrollIntoView({behavior:'smooth',block:'center'}));

const themeButton = document.querySelector('#themeButton');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const dark = theme === 'dark';
  document.querySelector('#themeIcon').textContent = dark ? '☀' : '☾';
  document.querySelector('#themeLabel').textContent = dark ? 'Modo claro' : 'Modo escuro';
  themeButton.title = dark ? 'Ativar modo claro' : 'Ativar modo escuro';
  themeButton.setAttribute('aria-label', themeButton.title);
}
let savedTheme = 'light';
try { savedTheme = localStorage.getItem('enlace-theme') || 'light'; } catch {}
applyTheme(savedTheme === 'dark' ? 'dark' : 'light');
themeButton.addEventListener('click', () => {
  const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(nextTheme);
  try { localStorage.setItem('enlace-theme', nextTheme); } catch {}
});

renderRooms();
const networkInfoRequest = window.enlaceApp?.getNetworkInfo?.();
if (networkInfoRequest) {
  networkInfoPromise = networkInfoRequest.then(info => {
    if (info) networkInfo = info;
    if (networkInfo.warning) {
      console.error(networkInfo.warning);
      mediaDiagnostics.lastError = networkInfo.warning;
      toast(networkInfo.warning);
    }
    if (activeRoom && roomIsHost) renderServerAddresses();
    return networkInfo;
  }).catch(error => {
    console.error('Não foi possível carregar as configurações de rede:', error);
    networkInfo.warning = 'Não foi possível carregar as configurações de rede; usando STUN padrão.';
    mediaDiagnostics.lastError = networkInfo.warning;
    toast(networkInfo.warning);
    return networkInfo;
  });
}
window.enlaceApp?.onNetworkEvent?.(event => {
  if (event.type === 'server-error') toast('O servidor local não conseguiu abrir a porta de rede. Reinicie o Enlace.');
});

window.enlaceApp?.onControlEvent?.(event => {
  if (event.type === 'worker-stopped' || event.type === 'expired') {
    if (controlGrantedToPeer) sendControlMessage({ type: 'control:revoked' });
    controlGrantedToPeer = false;
    controlPeerId = null;
    updateControlView();
    toast(event.type === 'expired' ? 'A sessão de controle remoto expirou.' : 'O controle remoto foi interrompido.');
  }
});

window.enlaceApp?.restoreLogin?.().then(account => {
  if (account?.username) enterApp(account);
  else showAuthScreen(account?.error || '');
}).catch(error => showAuthScreen(error.message || 'Não foi possível carregar a sessão salva.'));

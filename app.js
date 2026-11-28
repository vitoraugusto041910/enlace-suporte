const homeView = document.querySelector('#homeView');
const roomView = document.querySelector('#roomView');
const roomList = document.querySelector('#roomList');
const roomCodeInput = document.querySelector('#roomCode');
const stage = document.querySelector('#screenStage');
const screenVideo = document.querySelector('#screenVideo');
const remoteVideo = document.querySelector('#remoteVideo');
const remoteCanvas = document.querySelector('#remoteCanvas');
const remoteCanvasContext = remoteCanvas.getContext('2d');
const videoGrid = document.querySelector('#videoGrid');
const mediaNotice = document.querySelector('#mediaNotice');
const dialog = document.querySelector('#infoDialog');
let activeRoom = null;
let stream = null;
let remoteStream = null;
let remoteSharing = false;
let remoteFrameMode = false;
let fallbackRequestTimer = null;
let fallbackFrameTimer = null;
let fallbackFrameBusy = false;
let fallbackFrameId = 0;
let lastRenderedFrameId = 0;
let signalSocket = null;
let peerId = null;
let roomPeers = new Set();
let peerConnections = new Map();
let roomIsHost = false;
let networkInfo = { port: 41910, addresses: [] };
let controlEnabled = false;
let toastTimer;
const rooms = [];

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
    { name: 'Você', detail: roomIsHost ? 'Anfitrião' : 'Participante', initials: 'V', host: roomIsHost },
    ...[...roomPeers].map(() => ({ name: 'Convidado', detail: 'Conectado', initials: 'C', host: false }))
  ];
  document.querySelector('#peopleList').innerHTML = people.map(person => `<div class="person-row"><div class="person-avatar" style="background:${person.host ? '#d9e8c5' : '#e8e2d7'};color:${person.host ? '#49662e' : '#816d52'}">${person.initials}</div><span class="person-info"><b>${person.name}</b><small>${person.detail}</small></span>${person.host ? '<span class="host-label">VOCÊ</span>' : ''}</div>`).join('');
  document.querySelector('#peopleCount').textContent = people.length;
  document.querySelector('#participantCount').textContent = `${people.length} participante${people.length > 1 ? 's' : ''}`;
  document.querySelector('#roomTitle').textContent = roomPeers.size ? 'Conexão estabelecida.' : roomIsHost ? 'Sala pronta.' : 'Você entrou na sala.';
}

function backHome() {
  activeRoom = null;
  stopShare('Aguardando compartilhamento', false);
  if (signalSocket) {
    try { signalSocket.send(JSON.stringify({ type: 'leave' })); } catch {}
    signalSocket.close();
    signalSocket = null;
  }
  for (const peer of peerConnections.values()) peer.connection.close();
  peerConnections.clear();
  roomPeers.clear();
  peerId = null;
  remoteSharing = false;
  remoteStream = null;
  remoteVideo.srcObject = null;
  remoteCanvas.width = 0;
  remoteCanvas.height = 0;
  remoteFrameMode = false;
  stopFallbackFrames();
  updateShareView();
  controlEnabled = false;
  document.querySelector('#toggleControl').classList.remove('on');
  document.querySelector('#toggleControl').textContent = 'Ativar nesta sessão';
  roomView.classList.remove('active-view');
  homeView.classList.add('active-view');
  document.querySelector('#crumbCurrent').textContent = 'Visão geral';
}

function resetShare() {
  stopShare('Aguardando compartilhamento');
}

function updateShareView() {
  const localSharing = Boolean(stream?.getVideoTracks().some(track => track.readyState === 'live'));
  const sharingCount = Number(localSharing) + Number(remoteSharing);
  videoGrid.hidden = sharingCount === 0;
  videoGrid.dataset.count = String(sharingCount);
  screenVideo.hidden = !localSharing;
  remoteVideo.hidden = !remoteSharing || remoteFrameMode;
  remoteCanvas.hidden = !remoteSharing || !remoteFrameMode;
  stage.querySelector('.stage-empty').hidden = sharingCount > 0;
  document.querySelector('#liveBadge').hidden = !localSharing;
  document.querySelector('#remoteLiveBadge').hidden = !remoteSharing;
  document.querySelector('#shareControls').hidden = !localSharing;
  document.querySelector('#screenStatus').textContent = localSharing && remoteSharing
    ? 'Vocês estão compartilhando'
    : localSharing ? 'Você está compartilhando'
      : remoteSharing ? 'Outra pessoa está compartilhando'
        : 'Aguardando compartilhamento';
  updateMediaNotice();
}

function updateMediaNotice() {
  if (!mediaNotice || !remoteSharing || remoteFrameMode) {
    if (mediaNotice) mediaNotice.hidden = true;
    return;
  }
  if (remoteVideo.videoWidth > 0 && remoteVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    mediaNotice.hidden = true;
    return;
  }
  const states = [...peerConnections.values()].map(entry => entry.connection.connectionState);
  const iceStates = [...peerConnections.values()].map(entry => entry.connection.iceConnectionState);
  if (states.includes('failed') || iceStates.includes('failed')) {
    mediaNotice.textContent = 'A sala conectou, mas a rede bloqueou o caminho do vídeo. Pode ser necessário liberar UDP ou usar uma rede com TURN.';
  } else if (states.includes('connected')) {
    mediaNotice.textContent = 'Canal de vídeo conectado; aguardando o primeiro quadro da tela.';
  } else {
    mediaNotice.textContent = 'Conectando o vídeo entre os computadores…';
  }
  mediaNotice.hidden = false;
}

remoteVideo.addEventListener('loadeddata', updateMediaNotice);
remoteVideo.addEventListener('playing', updateMediaNotice);
remoteVideo.addEventListener('playing', () => {
  if (remoteVideo.videoWidth > 0 && remoteFrameMode) {
    remoteFrameMode = false;
    lastRenderedFrameId = 0;
    sendFallbackCommand('fallback:stop');
    updateShareView();
  }
});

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
    const channel = [...peerConnections.values()].find(entry => entry.frameChannel?.readyState === 'open')?.frameChannel;
    if (remoteSharing && remoteVideo.videoWidth === 0 && channel) channel.send('fallback:start');
  }, 1800);
}

function startFallbackFrames() {
  if (fallbackFrameTimer) return;
  fallbackFrameTimer = setInterval(async () => {
    const channel = [...peerConnections.values()].find(entry => entry.frameChannel?.readyState === 'open')?.frameChannel;
    const sourceTrack = stream?.getVideoTracks().find(track => track.readyState === 'live');
    if (!channel || !sourceTrack || screenVideo.videoWidth <= 0 || screenVideo.videoHeight <= 0 || fallbackFrameBusy || channel.bufferedAmount > 350_000) return;
    fallbackFrameBusy = true;
    try {
      const scale = Math.min(1, 960 / screenVideo.videoWidth, 540 / screenVideo.videoHeight);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(screenVideo.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(screenVideo.videoHeight * scale));
      canvas.getContext('2d').drawImage(screenVideo, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.48));
      if (!blob || blob.size > 400_000 || channel.readyState !== 'open') return;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const chunkSize = 16_000;
      const totalChunks = Math.ceil(bytes.length / chunkSize);
      if (!totalChunks || totalChunks > 26) return;
      const frameId = ++fallbackFrameId;
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        if (channel.readyState !== 'open' || channel.bufferedAmount > 500_000) break;
        const start = chunkIndex * chunkSize;
        const chunk = bytes.subarray(start, Math.min(start + chunkSize, bytes.length));
        const packet = new ArrayBuffer(8 + chunk.length);
        const view = new DataView(packet);
        view.setUint32(0, frameId);
        view.setUint16(4, chunkIndex);
        view.setUint16(6, totalChunks);
        new Uint8Array(packet, 8).set(chunk);
        channel.send(packet);
      }
    } catch {} finally {
      fallbackFrameBusy = false;
    }
  }, 250);
}

function receiveFallbackPacket(entry, packet) {
  const view = new DataView(packet);
  const frameId = view.getUint32(0);
  const chunkIndex = view.getUint16(4);
  const totalChunks = view.getUint16(6);
  if (!totalChunks || totalChunks > 26 || chunkIndex >= totalChunks || frameId <= lastRenderedFrameId) return;
  const chunk = packet.slice(8);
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
  if (frame.size > 400_000) {
    entry.incomingFrames.delete(frameId);
    return;
  }
  for (const [id, pending] of entry.incomingFrames) if (Date.now() - pending.createdAt > 3000) entry.incomingFrames.delete(id);
  if (frame.received !== totalChunks) return;
  const jpeg = new Uint8Array(frame.size);
  let offset = 0;
  for (const part of frame.chunks) { jpeg.set(part, offset); offset += part.length; }
  entry.incomingFrames.delete(frameId);
  createImageBitmap(new Blob([jpeg], { type: 'image/jpeg' })).then(bitmap => {
    if (!remoteSharing || frameId <= lastRenderedFrameId) { bitmap.close(); return; }
    remoteCanvas.width = bitmap.width;
    remoteCanvas.height = bitmap.height;
    remoteCanvasContext.drawImage(bitmap, 0, 0);
    bitmap.close();
    lastRenderedFrameId = frameId;
    remoteFrameMode = true;
    updateShareView();
  }).catch(() => {});
}

function attachFrameChannel(entry, channel) {
  entry.frameChannel = channel;
  channel.binaryType = 'arraybuffer';
  channel.onopen = () => {
    updateMediaNotice();
    if (remoteSharing && remoteVideo.videoWidth === 0) scheduleFallbackRequest();
  };
  channel.onmessage = event => {
    if (typeof event.data === 'string') {
      if (event.data === 'fallback:start') startFallbackFrames();
      else if (event.data === 'fallback:stop') stopFallbackFrames();
    } else if (event.data instanceof ArrayBuffer && event.data.byteLength >= 8) {
      receiveFallbackPacket(entry, event.data);
    }
  };
  channel.onclose = () => { if (entry.frameChannel === channel) entry.frameChannel = null; };
}

function sendSignal(to, signal) {
  if (signalSocket?.readyState === WebSocket.OPEN) {
    signalSocket.send(JSON.stringify({ type: 'signal', to, signal }));
  }
}

async function createPeerConnection(remotePeerId) {
  if (peerConnections.has(remotePeerId)) return peerConnections.get(remotePeerId);
  const connection = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
  });
  const transceiver = connection.addTransceiver('video', { direction: 'sendrecv' });
  const entry = { connection, transceiver, pendingCandidates: [] };
  peerConnections.set(remotePeerId, entry);
  connection.ondatachannel = event => attachFrameChannel(entry, event.channel);
  connection.onicecandidate = event => {
    if (event.candidate) sendSignal(remotePeerId, { type: 'candidate', candidate: event.candidate });
  };
  connection.ontrack = event => {
    remoteStream = event.streams[0] || new MediaStream([event.track]);
    remoteVideo.srcObject = remoteStream;
    remoteVideo.muted = true;
    remoteVideo.play().catch(() => {});
    updateShareView();
  };
  connection.onconnectionstatechange = () => {
    if (connection.connectionState === 'failed') {
      toast('Não foi possível conectar os vídeos. Verifique a rede e o firewall.');
    }
    updateMediaNotice();
  };
  connection.oniceconnectionstatechange = updateMediaNotice;
  if (stream) await transceiver.sender.replaceTrack(stream.getVideoTracks()[0] || null);
  return entry;
}

async function startPeerNegotiation(remotePeerId) {
  const entry = await createPeerConnection(remotePeerId);
  if (!entry.frameChannel) {
    const channel = entry.connection.createDataChannel('screen-frame-fallback', { ordered: false, maxRetransmits: 1 });
    attachFrameChannel(entry, channel);
  }
  const offer = await entry.connection.createOffer();
  await entry.connection.setLocalDescription(offer);
  sendSignal(remotePeerId, { type: 'description', description: entry.connection.localDescription });
}

async function handlePeerSignal(remotePeerId, signal) {
  const entry = await createPeerConnection(remotePeerId);
  const connection = entry.connection;
  if (signal.type === 'description') {
    await connection.setRemoteDescription(signal.description);
    for (const candidate of entry.pendingCandidates.splice(0)) await connection.addIceCandidate(candidate);
    if (signal.description.type === 'offer') {
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      sendSignal(remotePeerId, { type: 'description', description: connection.localDescription });
    }
  } else if (signal.type === 'candidate') {
    if (connection.remoteDescription) await connection.addIceCandidate(signal.candidate);
    else entry.pendingCandidates.push(signal.candidate);
  }
}

function onSignalMessage(message) {
  if (message.type === 'room-closed') {
    toast('O anfitrião encerrou a sala.');
    backHome();
  } else if (message.type === 'peer-joined') {
    roomPeers.add(message.peerId);
    renderParticipants();
    if (peerId && peerId.localeCompare(message.peerId) < 0) startPeerNegotiation(message.peerId).catch(() => toast('Não foi possível iniciar a conexão de vídeo.'));
  } else if (message.type === 'peer-left') {
    roomPeers.delete(message.peerId);
    const entry = peerConnections.get(message.peerId);
    entry?.connection.close();
    peerConnections.delete(message.peerId);
    remoteSharing = false;
    remoteStream = null;
    remoteVideo.srcObject = null;
    remoteCanvas.width = 0;
    remoteCanvas.height = 0;
    remoteFrameMode = false;
    clearTimeout(fallbackRequestTimer);
    stopFallbackFrames();
    renderParticipants();
    updateShareView();
  } else if (message.type === 'signal') {
    handlePeerSignal(message.from, message.signal).catch(() => toast('A negociação do vídeo falhou. Tente entrar novamente na sala.'));
  } else if (message.type === 'sharing-state') {
    remoteSharing = message.active;
    if (remoteSharing) {
      remoteVideo.muted = true;
      remoteVideo.play().catch(() => {});
      scheduleFallbackRequest();
    } else {
      clearTimeout(fallbackRequestTimer);
      sendFallbackCommand('fallback:stop');
      stopFallbackFrames();
      remoteFrameMode = false;
      remoteCanvas.width = 0;
      remoteCanvas.height = 0;
    }
    updateShareView();
  }
}

function connectToRoom(code, mode, address) {
  if (signalSocket) backHome();
  const enteredAddress = address.trim().replace(/^wss?:\/\//i, '').replace(/\/$/, '');
  const hasPort = /:\d+$/.test(enteredAddress);
  const url = `ws://${enteredAddress}${hasPort ? '' : `:${networkInfo.port}`}`;
  let socket;
  try { socket = new WebSocket(url); } catch { toast('Informe um endereço IP válido do anfitrião.'); return; }
  signalSocket = socket;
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
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message.type === 'joined') {
      if (completed) return;
      completed = true;
      clearTimeout(timeout);
      peerId = message.peerId;
      roomPeers = new Set(message.peers);
      remoteSharing = Boolean(message.sharingPeers?.length);
      if (!rooms.includes(code)) {
        rooms.unshift(code);
        renderRooms();
      }
      for (const remotePeerId of roomPeers) {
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
    } else if (completed) onSignalMessage(message);
  };
  socket.onerror = () => {
    if (!completed) {
      completed = true;
      clearTimeout(timeout);
      signalSocket = null;
      toast('Não consegui conectar ao IP informado. Confira o endereço e a rede.');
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
  stream = null;
  stopFallbackFrames();
  if (previousStream) previousStream.getTracks().forEach(track => track.stop());
  screenVideo.srcObject = null;
  if (notifyPeer && signalSocket?.readyState === WebSocket.OPEN) {
    signalSocket.send(JSON.stringify({ type: 'sharing-state', active: false }));
  }
  for (const entry of peerConnections.values()) entry.transceiver.sender.replaceTrack(null).catch(() => {});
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
    toast('Informe o IP do anfitrião que aparece na sala dele.');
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

async function chooseAndShareScreen() {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    toast('Compartilhamento de tela indisponível neste navegador.');
    return;
  }
  const previousStream = stream;
  try {
    const nextStream = await navigator.mediaDevices.getDisplayMedia({video:{frameRate:20}, audio:false});
    const videoTrack = nextStream.getVideoTracks()[0];
    if (!videoTrack) {
      nextStream.getTracks().forEach(track => track.stop());
      return;
    }

    stream = nextStream;
    screenVideo.srcObject = nextStream;
    await Promise.all([...peerConnections.values()].map(entry => entry.transceiver.sender.replaceTrack(videoTrack)));
    if (signalSocket?.readyState === WebSocket.OPEN) {
      signalSocket.send(JSON.stringify({ type: 'sharing-state', active: true }));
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
document.querySelector('#switchScreen').addEventListener('click', () => chooseAndShareScreen());
document.querySelector('#stopShare').addEventListener('click', () => stopShare());
document.querySelector('#toggleControl').addEventListener('click', event => {
  controlEnabled = !controlEnabled;
  event.currentTarget.classList.toggle('on', controlEnabled);
  event.currentTarget.textContent = controlEnabled ? 'Controle permitido nesta sessão' : 'Ativar nesta sessão';
  toast(controlEnabled ? 'Demonstração: o controle remoto ainda não está conectado.' : 'Permissão de controle desligada.');
});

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
window.enlaceApp?.getNetworkInfo?.().then(info => {
  if (info) networkInfo = info;
  if (activeRoom && roomIsHost) {
    renderServerAddresses();
  }
}).catch(() => {});
window.enlaceApp?.onNetworkEvent?.(event => {
  if (event.type === 'server-error') toast('O servidor local não conseguiu abrir a porta de rede. Reinicie o Enlace.');
});

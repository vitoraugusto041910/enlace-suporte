const homeView = document.querySelector('#homeView');
const roomView = document.querySelector('#roomView');
const roomList = document.querySelector('#roomList');
const roomCodeInput = document.querySelector('#roomCode');
const stage = document.querySelector('#screenStage');
const screenVideo = document.querySelector('#screenVideo');
const dialog = document.querySelector('#infoDialog');
let activeRoom = null;
let stream = null;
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
  homeView.classList.remove('active-view');
  roomView.classList.add('active-view');
  document.querySelector('#crumbCurrent').textContent = `Sala ${code}`;
  document.querySelector('#roomCodeDisplay').textContent = code;
  document.querySelector('#roomTitle').textContent = isHost ? 'Sala pronta.' : 'Você entrou na sala.';
  const people = isHost
    ? [{name:'Você', detail:'Anfitrião', initials:'V', bg:'#d9e8c5', fg:'#49662e', host:true}]
    : [{name:'Você', detail:'Participante', initials:'V', bg:'#d9e8c5', fg:'#49662e'}, {name:'Anfitrião', detail:'Na sala', initials:'A', bg:'#e8e2d7', fg:'#816d52'}];
  document.querySelector('#peopleList').innerHTML = people.map(person => `<div class="person-row"><div class="person-avatar" style="background:${person.bg};color:${person.fg}">${person.initials}</div><span class="person-info"><b>${person.name}</b><small>${person.detail}</small></span>${person.host?'<span class="host-label">VOCÊ</span>':''}</div>`).join('');
  document.querySelector('#peopleCount').textContent = people.length;
  document.querySelector('#participantCount').textContent = `${people.length} participante${people.length>1?'s':''}`;
  document.querySelector('#screenStatus').textContent = 'Aguardando compartilhamento';
  resetShare();
}

function backHome() {
  stopShare();
  activeRoom = null;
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

function setShareState(isSharing, status) {
  stage.querySelector('.stage-empty').hidden = isSharing;
  screenVideo.hidden = !isSharing;
  document.querySelector('#liveBadge').hidden = !isSharing;
  document.querySelector('#shareControls').hidden = !isSharing;
  document.querySelector('#screenStatus').textContent = status;
}

function stopShare(status = 'Compartilhamento encerrado') {
  const previousStream = stream;
  stream = null;
  if (previousStream) previousStream.getTracks().forEach(track => track.stop());
  screenVideo.srcObject = null;
  setShareState(false, status);
}

document.querySelector('#createRoom').addEventListener('click', () => {
  const code = newCode();
  rooms.unshift(code);
  renderRooms();
  showRoom(code, true);
});

document.querySelector('#joinRoom').addEventListener('click', () => {
  const code = roomCodeInput.value.trim().toUpperCase();
  if (!/^[A-Z]{3}[0-9]{4}$/.test(code)) {
    toast('Digite um código no formato ABC1234.');
    roomCodeInput.focus();
    return;
  }
  toast('Modo de demonstração: a sala existe apenas neste computador.');
  showRoom(code, false);
});
roomCodeInput.addEventListener('keydown', event => { if(event.key === 'Enter') document.querySelector('#joinRoom').click(); });
roomCodeInput.addEventListener('input', () => { roomCodeInput.value = roomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g,''); });

document.querySelector('#copyCode').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(activeRoom); toast('Código copiado.'); }
  catch { toast(`Código da sala: ${activeRoom}`); }
});
document.querySelector('#inviteCopy').addEventListener('click', () => document.querySelector('#copyCode').click());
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
    setShareState(true, 'Você está compartilhando');
    videoTrack.addEventListener('ended', () => {
      if (stream !== nextStream) return;
      stream = null;
      screenVideo.srcObject = null;
      setShareState(false, 'Compartilhamento encerrado');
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

const screenGrid = document.querySelector('#screensGrid');
const windowsGrid = document.querySelector('#windowsGrid');
const screensSection = document.querySelector('#screensSection');
const windowsSection = document.querySelector('#windowsSection');
const emptyState = document.querySelector('#pickerEmpty');
const shareButton = document.querySelector('#shareButton');
const cancelButton = document.querySelector('#cancelButton');
let selectedId = null;
let sourceButtons = [];

try {
  document.documentElement.dataset.theme = localStorage.getItem('enlace-theme') === 'dark' ? 'dark' : 'light';
} catch {
  document.documentElement.dataset.theme = 'light';
}

function selectSource(source, button) {
  selectedId = source.id;
  document.querySelectorAll('.source-card').forEach(card => {
    const active = card === button;
    card.classList.toggle('selected', active);
    card.setAttribute('aria-pressed', String(active));
  });
  shareButton.disabled = false;
  shareButton.querySelector('.share-label')?.remove();
  shareButton.setAttribute('aria-label', `Compartilhar ${source.name}`);
}

function createSourceCard(source) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'source-card';
  card.setAttribute('aria-pressed', 'false');
  card.setAttribute('aria-label', `Selecionar ${source.name}`);

  const preview = document.createElement('span');
  preview.className = 'source-preview';
  const previewImage = source.thumbnail || source.appIcon;
  if (previewImage) {
    const image = document.createElement('img');
    image.src = previewImage;
    image.alt = '';
    image.draggable = false;
    if (!source.thumbnail) preview.classList.add('preview-placeholder', 'app-icon-preview');
    preview.append(image);
  } else {
    preview.classList.add('preview-placeholder');
    preview.textContent = source.kind === 'screen' ? '▣' : '▱';
  }

  const details = document.createElement('span');
  details.className = 'source-details';
  const icon = document.createElement('span');
  icon.className = 'source-kind-icon';
  icon.textContent = source.kind === 'screen' ? '▣' : '▱';
  const name = document.createElement('span');
  name.className = 'source-name';
  name.textContent = source.name;
  details.append(icon, name);
  card.append(preview, details);

  card.addEventListener('click', () => selectSource(source, card));
  card.addEventListener('dblclick', () => shareSelected());
  sourceButtons.push(card);
  return card;
}

async function shareSelected() {
  if (!selectedId) return;
  shareButton.disabled = true;
  shareButton.classList.add('busy');
  shareButton.innerHTML = '<span class="button-spinner"></span> Preparando…';
  await window.screenPicker.select(selectedId);
}

async function loadSources() {
  try {
    const sources = await window.screenPicker.getSources();
    const screens = sources.filter(source => source.kind === 'screen');
    const windows = sources.filter(source => source.kind === 'window');

    screensSection.hidden = screens.length === 0;
    windowsSection.hidden = windows.length === 0;
    emptyState.hidden = sources.length !== 0;

    screens.forEach(source => screenGrid.append(createSourceCard(source)));
    windows.forEach(source => windowsGrid.append(createSourceCard(source)));

    if (sourceButtons.length) {
      selectSource(screens[0] || windows[0], sourceButtons[0]);
      sourceButtons[0].focus();
    } else {
      shareButton.disabled = true;
      cancelButton.focus();
    }
  } catch {
    emptyState.hidden = false;
    emptyState.querySelector('b').textContent = 'Não foi possível listar as telas';
    emptyState.querySelector('small').textContent = 'Feche esta janela e tente compartilhar novamente.';
    cancelButton.focus();
  }
}

shareButton.addEventListener('click', shareSelected);
cancelButton.addEventListener('click', () => window.screenPicker.cancel());
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.preventDefault();
    window.screenPicker.cancel();
  }
  if (event.key.startsWith('Arrow') && sourceButtons.length) {
    const current = sourceButtons.indexOf(document.activeElement);
    if (current < 0) return;
    event.preventDefault();
    const next = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
      ? (current - 1 + sourceButtons.length) % sourceButtons.length
      : (current + 1) % sourceButtons.length;
    sourceButtons[next].focus();
    sourceButtons[next].click();
  }
  if (event.key === 'Enter' && document.activeElement?.classList.contains('source-card')) {
    event.preventDefault();
    shareSelected();
  }
});

loadSources();

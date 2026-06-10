// Video Expand Extension — content.js v3

const EXPANDED_CLASS = 'li-video-expanded';
let isExpanded = false;
let savedState = null;
let overlay = null;
let bar = null;
let expandBtn = null;
let modalOpen = false;

// ── Selector presets ─────────────────────────────────────────────────────────
const DEFAULT_PRESETS = [
  { label: 'LinkedIn live/replay', selector: '[data-vjs-player]' },
  { label: 'YouTube',              selector: '#movie_player' },
  { label: 'YouTube Shorts',       selector: '#shorts-player' },
  { label: 'Twitter/X video',      selector: '[data-testid="videoPlayer"]' },
  { label: 'Video genérico',       selector: 'video' },
];

function getCustomSelectors() {
  try { return JSON.parse(localStorage.getItem('videoexpand_selectors') || '[]'); }
  catch { return []; }
}
function saveCustomSelectors(arr) {
  localStorage.setItem('videoexpand_selectors', JSON.stringify(arr));
}

// ── Player finder ─────────────────────────────────────────────────────────────
function findPlayerContainer(overrideSelector) {
  const sels = overrideSelector
    ? [overrideSelector]
    : [...DEFAULT_PRESETS, ...getCustomSelectors()].map(s => s.selector);

  for (const sel of sels) {
    try {
      const el = document.querySelector(sel);
      if (!el) continue;
      let target = el;
      for (let i = 0; i < 5; i++) {
        const r = target.getBoundingClientRect();
        if (r.width > 200 && r.height > 100) break;
        if (!target.parentElement || target.parentElement === document.body) break;
        target = target.parentElement;
      }
      return target;
    } catch { /* invalid selector */ }
  }
  return null;
}

// ── Style helpers ─────────────────────────────────────────────────────────────
const PROPS = ['position','top','left','right','bottom','width','height','zIndex',
  'margin','padding','transform','borderRadius','maxWidth','maxHeight',
  'overflow','display','aspectRatio','background','backgroundColor'];

function saveStyles(el) {
  const s = {};
  PROPS.forEach(p => { s[p] = el.style[p] || ''; });
  return s;
}
function restoreStyles(el, saved) {
  PROPS.forEach(p => { el.style[p] = saved[p]; });
}

// ── Expand / Collapse ─────────────────────────────────────────────────────────
function expand(overrideSelector) {
  const container = findPlayerContainer(overrideSelector);
  if (!container) {
    showToast('No se encontró ningún video 😕');
    return;
  }

  closeModal();
  isExpanded = true;

  savedState = {
    container,
    styles: saveStyles(container),
    nextSibling: container.nextSibling,
    parentEl: container.parentElement,
  };

  // Backdrop — clicking it collapses
  overlay = document.createElement('div');
  overlay.id = 'li-expand-backdrop';
  overlay.addEventListener('click', collapse);
  document.body.appendChild(overlay);

  // Detach from original position so no ancestor clips it
  document.body.appendChild(container);

  Object.assign(container.style, {
    position: 'fixed',
    top: '0', left: '0', right: '0', bottom: '0',
    width: '100vw', height: '100vh',
    zIndex: '999990',
    margin: '0', padding: '0',
    transform: 'none', borderRadius: '0',
    maxWidth: '100vw', maxHeight: '100vh',
    overflow: 'hidden', display: 'block',
    aspectRatio: 'unset', background: '#000',
  });
  container.classList.add(EXPANDED_CLASS);

  // Fix video.js wrapper
  const vjsWrapper = container.querySelector('[data-vjs-player]');
  if (vjsWrapper && vjsWrapper !== container) {
    savedState.vjsStyles = saveStyles(vjsWrapper);
    Object.assign(vjsWrapper.style, {
      width: '100%', height: '100%',
      maxWidth: '100%', maxHeight: '100%',
      aspectRatio: 'unset', position: 'relative',
    });
  }

  // Fix .vjs-tech and/or raw <video>
  const techEl = container.querySelector('.vjs-tech') || container.querySelector('video');
  if (techEl) {
    savedState.techStyles = saveStyles(techEl);
    Object.assign(techEl.style, {
      width: '100%', height: '100%',
      objectFit: 'contain',
      maxWidth: '100%', maxHeight: '100%',
      position: 'absolute',
      top: '0', left: '0',
    });
  }

  updateExpandBtn(true);
  bar.classList.add('li-bar-expanded');
  clampBarToViewport();
}

function collapse() {
  if (!savedState) return;
  isExpanded = false;

  const { container, styles, parentEl, nextSibling } = savedState;

  restoreStyles(container, styles);
  container.classList.remove(EXPANDED_CLASS);

  if (savedState.vjsStyles) {
    const vjs = container.querySelector('[data-vjs-player]');
    if (vjs) restoreStyles(vjs, savedState.vjsStyles);
  }
  if (savedState.techStyles) {
    const tech = container.querySelector('.vjs-tech') || container.querySelector('video');
    if (tech) restoreStyles(tech, savedState.techStyles);
  }

  if (parentEl) {
    nextSibling ? parentEl.insertBefore(container, nextSibling) : parentEl.appendChild(container);
  }

  if (overlay) { overlay.remove(); overlay = null; }
  savedState = null;
  updateExpandBtn(false);
  bar.classList.remove('li-bar-expanded');
}

function updateExpandBtn(expanded) {
  if (!expandBtn) return;
  expandBtn.textContent = expanded ? '✕  Salir' : '⛶  Expandir';
  expandBtn.dataset.active = expanded ? '1' : '0';
}

// ── Modal (settings) ──────────────────────────────────────────────────────────
function openModal() {
  if (modalOpen) return;
  modalOpen = true;

  const backdrop = document.createElement('div');
  backdrop.id = 'li-modal-backdrop';
  backdrop.addEventListener('click', e => { if (e.target === backdrop) closeModal(); });

  const modal = document.createElement('div');
  modal.id = 'li-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Selectores personalizados');

  // Header
  const header = el('div', 'li-modal-header');
  header.appendChild(elText('h2', 'li-modal-title', 'Selectores de video'));
  const closeBtn = el('button', 'li-modal-close');
  closeBtn.textContent = '✕';
  closeBtn.title = 'Cerrar';
  closeBtn.setAttribute('aria-label', 'Cerrar');
  closeBtn.addEventListener('click', closeModal);
  header.appendChild(closeBtn);
  modal.appendChild(header);

  modal.appendChild(elText('p', 'li-modal-desc',
    'Estos selectores CSS le dicen a la extensión qué elemento del DOM expandir. Los predeterminados funcionan en los sitios listados; agrega los tuyos para cualquier otro sitio.'));

  // Presets section
  modal.appendChild(elText('div', 'li-section-label', 'Predeterminados'));
  const presetGrid = el('div', 'li-preset-grid');
  DEFAULT_PRESETS.forEach(p => {
    const row = el('div', 'li-preset-row');
    row.appendChild(elText('span', 'li-preset-name', p.label));
    const code = el('code', 'li-preset-code');
    code.textContent = p.selector;
    const tryBtn = el('button', 'li-try-btn');
    tryBtn.textContent = '▶ Probar';
    tryBtn.addEventListener('click', () => expand(p.selector));
    row.appendChild(code);
    row.appendChild(tryBtn);
    presetGrid.appendChild(row);
  });
  modal.appendChild(presetGrid);

  // Custom section
  modal.appendChild(elText('div', 'li-section-label', 'Personalizados'));
  const customList = el('div', 'li-custom-list');
  modal.appendChild(customList);

  function renderCustom() {
    customList.innerHTML = '';
    const items = getCustomSelectors();
    if (!items.length) {
      customList.appendChild(elText('div', 'li-empty', 'Ninguno todavía — agrega uno abajo'));
      return;
    }
    items.forEach((item, i) => {
      const row = el('div', 'li-custom-row');
      const info = el('div', 'li-custom-info');
      info.appendChild(elText('span', 'li-preset-name', item.label));
      const code = el('code', 'li-preset-code'); code.textContent = item.selector;
      info.appendChild(code);
      const actions = el('div', 'li-custom-actions');
      const tb = el('button', 'li-try-btn'); tb.textContent = '▶ Probar';
      tb.addEventListener('click', () => expand(item.selector));
      const db = el('button', 'li-del-btn'); db.textContent = '✕ Borrar';
      db.addEventListener('click', () => {
        const list = getCustomSelectors(); list.splice(i, 1);
        saveCustomSelectors(list); renderCustom();
      });
      actions.appendChild(tb); actions.appendChild(db);
      row.appendChild(info); row.appendChild(actions);
      customList.appendChild(row);
    });
  }
  renderCustom();

  // Add form
  modal.appendChild(elText('div', 'li-section-label', 'Agregar selector'));
  const form = el('div', 'li-add-form');
  const nameIn = input('Nombre  (ej: Vimeo player)', false);
  const selIn  = input('Selector CSS  (ej: .vp-container)', true);
  form.appendChild(nameIn);
  form.appendChild(selIn);

  const formActions = el('div', 'li-form-actions');
  const testBtn = el('button', 'li-btn-ghost'); testBtn.textContent = '▶ Probar selector';
  testBtn.addEventListener('click', () => {
    const s = selIn.value.trim();
    if (!s) return showToast('Escribe un selector primero');
    expand(s);
  });
  const saveBtn = el('button', 'li-btn-primary'); saveBtn.textContent = '+ Guardar';
  saveBtn.addEventListener('click', () => {
    const s = selIn.value.trim();
    if (!s) return showToast('El selector no puede estar vacío');
    const list = getCustomSelectors();
    list.push({ label: nameIn.value.trim() || s, selector: s });
    saveCustomSelectors(list);
    nameIn.value = ''; selIn.value = '';
    renderCustom();
    showToast('Selector guardado ✓');
  });
  formActions.appendChild(testBtn); formActions.appendChild(saveBtn);
  form.appendChild(formActions);
  modal.appendChild(form);

  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);

  // Focus trap
  setTimeout(() => closeBtn.focus(), 50);
}

function closeModal() {
  const bd = document.getElementById('li-modal-backdrop');
  if (bd) bd.remove();
  modalOpen = false;
}

// ── DOM helpers ───────────────────────────────────────────────────────────────
function el(tag, cls) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  return e;
}
function elText(tag, cls, text) {
  const e = el(tag, cls); e.textContent = text; return e;
}
function input(placeholder, mono) {
  const i = el('input', 'li-input' + (mono ? ' li-mono' : ''));
  i.type = 'text'; i.placeholder = placeholder; return i;
}

// ── Draggable bar ─────────────────────────────────────────────────────────────
function makeDraggable(el) {
  let dragging = false, ox = 0, oy = 0;

  el.addEventListener('mousedown', e => {
    if (e.target.tagName === 'BUTTON') return;
    dragging = true;
    const r = el.getBoundingClientRect();
    ox = e.clientX - r.left; oy = e.clientY - r.top;
    el.style.transition = 'none';
    e.preventDefault();
  });

  document.addEventListener('mousemove', e => {
    if (!dragging) return;
    move(e.clientX - ox, e.clientY - oy);
  });
  document.addEventListener('mouseup', () => { dragging = false; el.style.transition = ''; });

  // Touch
  el.addEventListener('touchstart', e => {
    if (e.target.tagName === 'BUTTON') return;
    dragging = true;
    const r = el.getBoundingClientRect(), t = e.touches[0];
    ox = t.clientX - r.left; oy = t.clientY - r.top;
    el.style.transition = 'none';
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!dragging) return;
    e.preventDefault();
    const t = e.touches[0]; move(t.clientX - ox, t.clientY - oy);
  }, { passive: false });
  document.addEventListener('touchend', () => { dragging = false; el.style.transition = ''; });

  function move(x, y) {
    const maxX = window.innerWidth  - el.offsetWidth;
    const maxY = window.innerHeight - el.offsetHeight;
    el.style.left   = Math.max(0, Math.min(x, maxX)) + 'px';
    el.style.top    = Math.max(0, Math.min(y, maxY)) + 'px';
    el.style.right  = 'auto';
    el.style.bottom = 'auto';
  }
}

function clampBarToViewport() {
  if (!bar) return;
  const r = bar.getBoundingClientRect();
  const maxX = window.innerWidth  - bar.offsetWidth;
  const maxY = window.innerHeight - bar.offsetHeight;
  if (r.right > window.innerWidth || r.bottom > window.innerHeight ||
      r.left < 0 || r.top < 0) {
    bar.style.right  = '24px';
    bar.style.bottom = '24px';
    bar.style.left   = 'auto';
    bar.style.top    = 'auto';
  }
}

// ── Build bar ─────────────────────────────────────────────────────────────────
function injectBar() {
  if (document.getElementById('li-expand-bar')) return;

  bar = el('div', null); bar.id = 'li-expand-bar';

  const grip = el('span', 'li-grip'); grip.textContent = '⠿'; grip.title = 'Arrastrar';

  expandBtn = el('button', 'li-expand-btn');
  expandBtn.dataset.active = '0';
  expandBtn.textContent = '⛶  Expandir';
  expandBtn.addEventListener('click', () => isExpanded ? collapse() : expand());

  const settingsBtn = el('button', 'li-settings-btn');
  settingsBtn.textContent = '⚙';
  settingsBtn.title = 'Selectores personalizados';
  settingsBtn.addEventListener('click', e => { e.stopPropagation(); modalOpen ? closeModal() : openModal(); });

  bar.appendChild(grip);
  bar.appendChild(expandBtn);
  bar.appendChild(settingsBtn);
  document.body.appendChild(bar);
  makeDraggable(bar);
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function showToast(msg) {
  document.getElementById('li-toast')?.remove();
  const t = el('div', null); t.id = 'li-toast'; t.textContent = msg;
  document.body.appendChild(t);
  requestAnimationFrame(() => { t.style.opacity = '1'; t.style.transform = 'translateY(0)'; });
  setTimeout(() => { t.style.opacity='0'; t.style.transform='translateY(6px)';
    setTimeout(() => t.remove(), 350); }, 2800);
}

// ── Global keys ───────────────────────────────────────────────────────────────
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (modalOpen) closeModal(); else if (isExpanded) collapse(); }
});

// ── Keep bar in viewport on resize ───────────────────────────────────────────
window.addEventListener('resize', clampBarToViewport);

// ── Init ──────────────────────────────────────────────────────────────────────
injectBar();
new MutationObserver(() => { if (!document.getElementById('li-expand-bar')) injectBar(); })
  .observe(document.body, { childList: true, subtree: false });

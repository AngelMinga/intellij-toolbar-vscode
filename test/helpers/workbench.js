// Ventana de VS Code simulada (jsdom) con titlebar-inject.js cargado. Reproduce lo que el script toca:
// barra de título, barra de actividad, editor, panel, barra de estado y QuickPick.
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

// IJT_INJECT: probar otra versión del script (p. ej. una anterior, para comprobar que los tests detectan fallos).
const INJECT = fs.readFileSync(process.env.IJT_INJECT || path.join(__dirname, '..', '..', 'titlebar-inject.js'), 'utf8');

const SKELETON = `<!doctype html><head></head><body><div class="monaco-workbench mac">
  <div class="part titlebar"><div class="titlebar-container"><div class="titlebar-left"></div><div class="titlebar-right"></div></div></div>
  <div class="part activitybar"><div class="content"><div class="composite-bar"><div class="monaco-action-bar"></div></div></div></div>
  <div class="part sidebar"><div class="title"><div class="title-label"><h2>Explorer</h2></div></div></div>
  <div class="part editor">
    <div class="editor-group-container active" id="g1"><div class="editor-container"></div></div>
    <div class="editor-group-container" id="g2"><div class="editor-container"></div></div>
  </div>
  <div class="part panel"><div class="title">
    <div class="composite-bar"><div class="action-item checked"><a class="action-label" aria-label="Terminal"></a></div></div>
    <div class="title-actions"><a class="action-label codicon codicon-panel-close" aria-label="Hide Panel"></a></div>
  </div></div>
  <div class="part statusbar"><div class="left-items"></div><div class="right-items"></div></div>
  <div class="quick-input-widget" style="display:none"><input class="qi"></div>
</div></body>`;

// Items de VS Code que el script reconoce, y en qué lado de la barra de estado los crea VS Code.
const RIGHT = new Set(['ijt.mode', 'ijt.position', 'ijt.reloadBtn', 'ijt.moreBtn', 'ijt.searchBtn', 'ijt.settingsBtn',
  'runConfigurations.device', 'runConfigurations.selector', 'runConfigurations.run', 'runConfigurations.debug']);

// Ventanas creadas: se cierran al final de cada archivo de tests (el script deja un intervalo de 2 s activo
// y, si no, el proceso no termina).
const windows = [];
let closing = false;
require('node:test').after(() => { closing = true; windows.forEach(w => w.close()); });
// Consola de la ventana → la de Node, salvo al cerrar (un fotograma pendiente sobre la ventana ya cerrada).
const virtualConsole = () => {
  const vc = new VirtualConsole();
  vc.on('error', (...a) => { if (!closing) console.error(...a); });
  vc.on('warn', (...a) => { if (!closing) console.warn(...a); });
  return vc;
};

function createWorkbench({ fetch, now } = {}) {
  const dom = new JSDOM(SKELETON, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: virtualConsole() });
  const w = dom.window;
  windows.push(w);
  const d = w.document;
  // jsdom no hace layout: rectángulos fijos que siguen a style.left/top (el QuickPick se recoloca midiendo).
  w.HTMLElement.prototype.getClientRects = function () { return this.style && this.style.display === 'none' ? [] : [1]; };
  w.HTMLElement.prototype.getBoundingClientRect = function () {
    const l = parseFloat(this.style && this.style.left) || 0;
    const t = parseFloat(this.style && this.style.top) || 0;
    return { left: l, top: t, right: l + 100, bottom: t + 100, width: 100, height: 100 };
  };
  Object.defineProperty(w.HTMLElement.prototype, 'offsetWidth', { get() { return 100; } });
  w.fetch = fetch || (() => Promise.resolve({ ok: true, json: () => Promise.resolve({}) }));
  if (now) w.Date.now = now;

  // "VS Code": registro de items vivos, como su barra de estado.
  const live = new Map();
  const create = (id, { text = '$(x)', label, onClick } = {}) => {
    const el = d.createElement('div');
    el.className = 'statusbar-item';
    el.id = 'ext.' + id;
    const a = d.createElement('a');
    a.tabIndex = -1;
    a.textContent = text;
    if (onClick) a.addEventListener('click', onClick);
    el.appendChild(a);
    if (label) el.setAttribute('aria-label', label);
    d.querySelector(RIGHT.has(id) ? '.right-items' : '.left-items').appendChild(el);
    live.set(id, el);
    return el;
  };
  // dispose normal de VS Code: container.remove()
  const dispose = id => { const el = live.get(id); if (el) el.remove(); live.delete(id); };
  // Refresco completo (appendStatusbarEntries): vacía la barra y vuelve a meter solo los vivos.
  const fullRefresh = () => {
    for (const c of d.querySelectorAll('.left-items, .right-items')) c.textContent = '';
    for (const [id, el] of live) d.querySelector(RIGHT.has(id) ? '.right-items' : '.left-items').appendChild(el);
  };
  // Dónde está un item: 'titlebar' | 'column' | 'editor' | 'statusbar' | 'lost' | 'none'; "dead:" si no es el vivo.
  const where = id => {
    const els = [...d.querySelectorAll(`.statusbar-item[id$=".${id}"]`)];
    if (!els.length) return live.get(id) ? 'lost' : 'none';
    return els.map(el => (el === live.get(id) ? '' : 'dead:') + (
      el.closest('.ijt-titlebar-host') ? 'titlebar' : el.closest('.ijt-inspections-host') ? 'editor'
        : el.closest('.ijt-toolwindows') ? 'column' : el.closest('.part.statusbar') ? 'statusbar' : '?')).join('+');
  };

  const start = () => w.eval(INJECT);
  return { window: w, document: d, live, create, dispose, fullRefresh, where, start };
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = { createWorkbench, wait };

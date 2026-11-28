// titlebar-inject.js: colocar los botones, no romper la barra de estado de VS Code y cambiar de vista.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorkbench, wait } = require('./helpers/workbench');

function setup() {
  const wb = createWorkbench();
  wb.create('ijt.project', { text: 'my app' });
  wb.create('ijt.branchMenu');
  wb.create('ijt.mode', { label: 'Vista [ijt-mode:intellij]' });
  wb.create('runConfigurations.run');
  wb.create('ijt.tw.terminal');
  wb.create('ijt.tw.more', { label: 'More Tool Windows [ijt-pins:;] [ijt:1:ab]' });
  wb.start();
  return wb;
}

test('mueve proyecto y Run a la barra de título, y Terminal a la columna', async () => {
  const wb = setup();
  await wait(60);
  assert.equal(wb.where('ijt.project'), 'titlebar');
  assert.equal(wb.where('runConfigurations.run'), 'titlebar');
  assert.equal(wb.where('ijt.tw.terminal'), 'column');
});

test('VS Code puede insertar un item junto a uno movido (antes: NotFoundError y el item no aparecía)', async () => {
  const wb = setup();
  await wait(60);
  const bar = wb.document.querySelector('.left-items');
  const nuevo = wb.document.createElement('div');
  nuevo.className = 'statusbar-item';
  nuevo.id = 'ext.otro';
  assert.doesNotThrow(() => bar.insertBefore(nuevo, wb.live.get('ijt.project')));
  assert.ok(bar.contains(nuevo));
});

test('vista normal: quita todo y devuelve los items; vista IntelliJ: lo vuelve a poner', async () => {
  const wb = setup();
  await wait(60);
  const mode = wb.live.get('ijt.mode');
  mode.setAttribute('aria-label', 'Vista [ijt-mode:vscode]');
  mode.firstChild.textContent = '$(layout) IntelliJ';
  await wait(60);
  const d = wb.document;
  assert.equal(d.getElementById('ijt-titlebar-style'), null);
  assert.equal(d.querySelector('.ijt-titlebar-host, .ijt-toolwindows, .ijt-ph'), null);
  assert.equal(wb.where('runConfigurations.run'), 'statusbar');
  assert.equal(wb.window.localStorage.getItem('ijt.layoutMode'), 'vscode');

  mode.setAttribute('aria-label', 'Vista [ijt-mode:intellij]');
  mode.firstChild.textContent = '$(layout)';
  await wait(60);
  assert.ok(d.getElementById('ijt-titlebar-style'));
  assert.equal(wb.where('ijt.project'), 'titlebar');
});

test('en reposo no hace trabajo; el texto de un item (posición del cursor) no re-sincroniza', async () => {
  const wb = setup();
  const pos = wb.create('ijt.position', { text: '1:1' });
  let frames = 0;
  const raf = wb.window.requestAnimationFrame.bind(wb.window);
  wb.window.requestAnimationFrame = cb => { frames++; return raf(cb); };
  await wait(150);
  const records = [];
  new wb.window.MutationObserver(r => records.push(...r)).observe(wb.document, { childList: true, subtree: true, attributes: true, characterData: true });
  frames = 0;
  await wait(500);
  assert.equal(frames, 0, 'sincronizaciones en reposo');
  assert.equal(records.length, 0, 'cambios en el DOM en reposo');
  for (let i = 2; i <= 20; i++) { pos.firstChild.textContent = `${i}:1`; await wait(10); }
  await wait(60);
  assert.ok(frames <= 1, `sincronizaciones al mover el cursor: ${frames}`);
});

test('sin la extensión (desinstalada con la barra aún inyectada) a los 20 s VS Code vuelve a verse normal', async () => {
  let offset = 0;
  const wb = createWorkbench({ now: () => Date.now() + offset });
  wb.start();
  await wait(60);
  assert.ok(wb.document.getElementById('ijt-titlebar-style'), 'al arrancar todavía puede estar activándose');
  offset = 21000;
  wb.window.dispatchEvent(new wb.window.Event('resize'));
  await wait(60);
  assert.equal(wb.document.getElementById('ijt-titlebar-style'), null);
  wb.create('ijt.mode', { label: 'Vista [ijt-mode:intellij]' });
  await wait(60);
  assert.ok(wb.document.getElementById('ijt-titlebar-style'), 'si la extensión aparece, vuelve la vista');
});

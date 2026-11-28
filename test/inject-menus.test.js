// titlebar-inject.js: volver a pulsar el botón que abrió un menú (QuickPick) lo cierra.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorkbench, wait } = require('./helpers/workbench');

function setup({ closesOnBlur = true } = {}) {
  const wb = createWorkbench();
  const d = wb.document;
  const widget = d.querySelector('.quick-input-widget');
  const input = d.querySelector('.qi');
  const show = () => { widget.style.display = 'block'; input.focus(); };
  const hide = () => { widget.style.display = 'none'; };
  // "VS Code": el QuickPick se cierra al perder el foco (salvo ignoreFocusOut) o con Escape.
  if (closesOnBlur) input.addEventListener('blur', hide);
  widget.addEventListener('keydown', e => { if (e.keyCode === 27) hide(); });
  let runs = 0;
  const opens = () => { runs++; show(); };
  wb.create('ijt.branchMenu', { label: 'Ramas y acciones Git (MultiGit)', onClick: opens });
  wb.create('ijt.project', { text: 'my app', onClick: opens });
  wb.create('ijt.mode', { label: 'Vista [ijt-mode:intellij]' });
  wb.start();
  // Un clic real: mousedown (el foco pasa al botón) y click.
  const press = id => {
    const a = wb.live.get(id).firstChild;
    a.dispatchEvent(new wb.window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    a.focus();
    a.dispatchEvent(new wb.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  };
  return { wb, press, isOpen: () => widget.style.display !== 'none', runs: () => runs };
}

test('2º clic en el botón cierra su menú sin volver a ejecutar el comando; el 3º lo reabre', async () => {
  const s = setup();
  await wait(60);
  s.press('ijt.branchMenu'); await wait(60);
  assert.equal(s.isOpen(), true);
  s.press('ijt.branchMenu'); await wait(60);
  assert.equal(s.isOpen(), false);
  assert.equal(s.runs(), 1, 'el comando no se vuelve a ejecutar');
  s.press('ijt.branchMenu'); await wait(60);
  assert.equal(s.isOpen(), true);
});

test('con el menú de otro botón abierto, el clic abre el suyo', async () => {
  const s = setup();
  await wait(60);
  s.press('ijt.branchMenu'); await wait(60);
  s.press('ijt.project'); await wait(60);
  assert.equal(s.isOpen(), true);
  assert.equal(s.runs(), 2);
});

test('un menú que no se cierra al perder el foco se cierra con Escape', async () => {
  const s = setup({ closesOnBlur: false });
  await wait(60);
  s.press('ijt.branchMenu'); await wait(60);
  s.press('ijt.branchMenu'); await wait(60);
  assert.equal(s.isOpen(), false);
  assert.equal(s.runs(), 1);
});

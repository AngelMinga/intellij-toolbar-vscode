// titlebar-inject.js: que ningún botón quede muerto, perdido o sin efecto cuando VS Code reconstruye partes
// de la ventana o se reinicia el host de extensiones.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createWorkbench, wait } = require('./helpers/workbench');

function setup(fetchMode) {
  const calls = [];
  let mode = fetchMode || 'ok';
  const wb = createWorkbench({
    fetch: (url, opts) => {
      calls.push(url.split(':')[2]);
      if (mode === 'down') return Promise.reject(new TypeError('Failed to fetch'));
      if (mode === 'hang') return new Promise((_, reject) => opts.signal && opts.signal.addEventListener('abort', () => reject(new Error('abort'))));
      return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    }
  });
  const more = port => wb.create('ijt.tw.more', { label: `More Tool Windows [ijt-pins:;] [ijt:${port}:ab]` });
  for (const id of ['ijt.project', 'ijt.branchMenu', 'ijt.tw.terminal', 'ijt.inspections', 'ijt.reloadBtn', 'runConfigurations.run']) wb.create(id);
  wb.create('ijt.mode', { label: 'Vista [ijt-mode:intellij]' });
  more(1111);
  let nativeCloses = 0;
  wb.document.querySelector('.codicon-panel-close').addEventListener('click', () => nativeCloses++);
  wb.start();
  return { wb, calls, more, setMode: m => { mode = m; }, nativeCloses: () => nativeCloses };
}

const click = (wb, id) => wb.live.get(id).dispatchEvent(new wb.window.MouseEvent('click', { bubbles: true, cancelable: true }));

test('VS Code reconstruye la barra de título: los botones vuelven a su sitio', async () => {
  const { wb } = setup();
  await wait(60);
  for (const zone of wb.document.querySelectorAll('.titlebar-left, .titlebar-right')) {
    const fresh = wb.document.createElement('div');
    fresh.className = zone.className;
    zone.replaceWith(fresh);
  }
  await wait(60);
  assert.equal(wb.where('ijt.project'), 'titlebar');
  assert.equal(wb.where('runConfigurations.run'), 'titlebar');
});

test('se cierra el grupo de editores con las inspecciones: pasan al grupo activo', async () => {
  const { wb } = setup();
  await wait(60);
  wb.document.getElementById('g1').remove();
  wb.document.getElementById('g2').classList.add('active');
  await wait(60);
  assert.equal(wb.where('ijt.inspections'), 'editor');
});

test('reinicio del host con refresco completo: sin botones muertos, los nuevos en su sitio y el puerto nuevo', async () => {
  const { wb, calls, more } = setup();
  await wait(60);
  for (const id of [...wb.live.keys()]) if (id.startsWith('ijt.')) wb.live.delete(id);
  wb.fullRefresh();
  await wait(30);
  for (const id of ['ijt.project', 'ijt.branchMenu', 'ijt.tw.terminal', 'ijt.inspections']) wb.create(id);
  wb.create('ijt.mode', { label: 'Vista [ijt-mode:intellij]' });
  more(2222);
  await wait(60);
  assert.equal(wb.where('ijt.project'), 'titlebar');
  assert.equal(wb.where('ijt.tw.terminal'), 'column');
  assert.equal(wb.where('ijt.tw.more'), 'column');
  assert.equal(wb.where('ijt.reloadBtn'), 'none', 'el Hot Reload desechado no queda como botón muerto');
  calls.length = 0;
  click(wb, 'ijt.tw.terminal');
  await wait(30);
  assert.match(calls[0] || '', /^2222\//);
});

test('volver a pulsar la ventana abierta la cierra por el puente, sin ejecutar el comando de VS Code', async () => {
  const { wb, calls } = setup();
  await wait(60);
  let toggled = false;
  wb.live.get('ijt.tw.terminal').firstChild.addEventListener('click', () => { toggled = true; });
  click(wb, 'ijt.tw.terminal');
  await wait(30);
  assert.deepEqual(calls, ['1111/action']);
  assert.equal(toggled, false);
});

test('con el puente caído, la ventana se cierra con el botón nativo de VS Code', async () => {
  const s = setup('down');
  await wait(60);
  click(s.wb, 'ijt.tw.terminal');
  await wait(60);
  assert.equal(s.nativeCloses(), 1);
});

test('con el host colgado, se cierra con el botón nativo tras la espera máxima', async () => {
  const s = setup('hang');
  await wait(60);
  click(s.wb, 'ijt.tw.terminal');
  await wait(1700);
  assert.equal(s.nativeCloses(), 1);
});

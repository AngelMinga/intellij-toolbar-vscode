// toolbar.js y statusbar.js: sin repintados redundantes ni consultas de símbolos en cada pausa al escribir.
const test = require('node:test');
const assert = require('node:assert/strict');
const { installVscode, takeWrites, makeContext, wait } = require('./helpers/vscode-mock');

const mock = installVscode();
require('../toolbar').register(makeContext());
require('../statusbar').register(makeContext());

const moveCursor = edit => {
  if (edit) mock.editor.document.version++;
  const p = mock.editor.selections[0].active;
  mock.editor.selections[0].active = new mock.Position(0, p.character + 1);
  mock.editor.selection = mock.editor.selections[0];
  mock.fire('selection', { textEditor: mock.editor });
};

test.before(async () => { await wait(400); takeWrites(mock.writes); });

test('inicio y fin de debug: solo cambia Restart (⋮, lupa y ⚙ no se repintan)', () => {
  const session = { type: 'node' };
  mock.fire('debugStart', session); mock.fire('debugEnd', session);
  mock.fire('debugStart', session); mock.fire('debugEnd', session);
  assert.deepEqual(takeWrites(mock.writes), { 'ijt.restartBtn.show': 2, 'ijt.restartBtn.hide': 2 });
});

test('volver al mismo editor no repinta la ruta', async () => {
  mock.fire('activeEditor', mock.editor);
  mock.fire('activeEditor', mock.editor);
  await wait(400);
  assert.deepEqual(takeWrites(mock.writes), {});
});

test('al escribir no pide los símbolos en cada pausa corta; al moverse sin editar usa la caché', async () => {
  let before = mock.state.symbolCalls;
  for (let i = 0; i < 10; i++) { moveCursor(true); await wait(300); }
  assert.ok(mock.state.symbolCalls - before <= 1, `consultas mientras escribe: ${mock.state.symbolCalls - before}`);
  await wait(1400);
  assert.ok(mock.state.symbolCalls - before >= 1, 'al parar de escribir, una consulta');
  before = mock.state.symbolCalls;
  for (let i = 0; i < 5; i++) { moveCursor(false); await wait(300); }
  assert.equal(mock.state.symbolCalls - before, 0);
});

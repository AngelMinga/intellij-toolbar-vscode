// injection.js: activación guiada de la barra de título, actualización y retirada.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { installVscode, makeContext } = require('./helpers/vscode-mock');

const mock = installVscode();
const injection = require('../injection');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ijt-injection-'));
const html = path.join(tmp, 'app/out/vs/code/electron-browser/workbench/workbench.html');
const extDir = path.join(tmp, 'ext');
const stable = path.join(tmp, 'storage', 'titlebar-inject.js');
fs.mkdirSync(path.dirname(html), { recursive: true });
fs.mkdirSync(extDir);
fs.writeFileSync(html, '<html></html>');
fs.writeFileSync(path.join(extDir, 'titlebar-inject.js'), '// v1');
mock.vscode.env.appRoot = path.join(tmp, 'app');

const LOADER = { id: 'be5invis.vscode-custom-css' };
const IMPORTS = 'vscode_custom_css.imports';
const isInjected = () => fs.readFileSync(html, 'utf8').includes('VSCODE-CUSTOM-CSS-START');
const questions = [];
let answers = [];
mock.vscode.window.showInformationMessage = async (msg, ...buttons) => { questions.push(msg); return answers.shift(); };
mock.vscode.window.showWarningMessage = async msg => { questions.push('AVISO: ' + msg); };
mock.state.onCommand = cmd => {
  if (cmd === 'workbench.extensions.installExtension') mock.state.extensions.push(LOADER);
  if (cmd === 'extension.installCustomCSS' || cmd === 'extension.updateCustomCSS') fs.writeFileSync(html, '<!-- VSCODE-CUSTOM-CSS-START -->');
  if (cmd === 'extension.uninstallCustomCSS') fs.writeFileSync(html, '<html></html>');
};
mock.state.config[IMPORTS] = [];

const ctx = makeContext({ extensionPath: extDir, globalStorageUri: { fsPath: path.join(tmp, 'storage') }, extension: { packageJSON: { version: '0.17.0' } } });
ctx.globalState.get = (() => { const m = new Map(); ctx.globalState.update = async (k, v) => m.set(k, v); return k => m.get(k); })();

const step = async ans => { answers = ans; questions.length = 0; mock.commandsRun.length = 0; await injection.check(ctx); };

test('persona nueva sin el loader: pregunta, lo instala, añade el import a la ruta fija e inyecta', async () => {
  await step(['Activar', 'Más tarde']);
  assert.match(questions[0], /¿activar la barra de título/);
  assert.ok(mock.commandsRun.includes('workbench.extensions.installExtension'));
  assert.deepEqual(mock.state.config[IMPORTS], [require('node:url').pathToFileURL(stable).href]);
  assert.equal(fs.readFileSync(stable, 'utf8'), '// v1');
  assert.ok(isInjected());
});

test('arranque siguiente sin cambios: no pregunta ni toca nada', async () => {
  await step([]);
  assert.deepEqual(questions, []);
  assert.deepEqual(mock.commandsRun, []);
});

test('versión nueva del plugin con otro script: actualiza la copia y reinyecta', async () => {
  fs.writeFileSync(path.join(extDir, 'titlebar-inject.js'), '// v2');
  await step(['Más tarde']);
  assert.equal(fs.readFileSync(stable, 'utf8'), '// v2');
  assert.ok(mock.commandsRun.includes('extension.updateCustomCSS'));
});

test('VS Code actualizado (borró la inyección): la reactiva sola', async () => {
  fs.writeFileSync(html, '<html></html>');
  mock.vscode.version = '1.149.0';
  await step(['Más tarde']);
  assert.ok(mock.commandsRun.includes('extension.installCustomCSS'));
  assert.ok(isInjected());
});

test('quitar la barra de título: quita el import y la inyección', async () => {
  answers = ['Más tarde'];
  await injection.disable();
  assert.deepEqual(mock.state.config[IMPORTS], []);
  assert.equal(isInjected(), false);
});

test('sin activar, pregunta una vez por versión; "No volver a preguntar" se respeta en las siguientes', async () => {
  await step([]); // misma versión que ya preguntó (0.17.0)
  assert.deepEqual(questions, []);
  ctx.extension.packageJSON.version = '0.17.1';
  await step(['No volver a preguntar']);
  assert.equal(questions.length, 1);
  ctx.extension.packageJSON.version = '0.18.0';
  await step([]);
  assert.equal(questions.length, 0);
});

test('import de desarrollo (al repositorio): se respeta, sin preguntas ni copias', async () => {
  mock.state.config[IMPORTS] = ['file:///Users/dev/repo/titlebar-inject.js'];
  fs.writeFileSync(html, '<!-- VSCODE-CUSTOM-CSS-START -->');
  fs.writeFileSync(path.join(extDir, 'titlebar-inject.js'), '// v3');
  await step([]);
  assert.deepEqual(questions, []);
  assert.equal(fs.readFileSync(stable, 'utf8'), '// v2');
});

// bridge.js: el puente local solo responde a la ventana de VS Code, con el token de la sesión.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { installVscode, makeContext } = require('./helpers/vscode-mock');

const mock = installVscode();
const bridge = require('../bridge');
const pins = require('../pins');

const VSCODE_ORIGIN = 'vscode-file://vscode-app';
let port, token;

test.before(async () => {
  const ctx = makeContext();
  pins.init(ctx);
  pins.register(ctx);
  const branchItem = mock.vscode.window.createStatusBarItem('ijt.branchMenu');
  bridge.start(ctx, branchItem);
  // El puerto y el token se publican en el aria-label del botón de rama (sin MultiGit instalado).
  for (let i = 0; i < 50 && !port; i++) {
    const m = /\[ijt:(\d+):([0-9a-f]+)\]/.exec((branchItem.accessibilityInformation || {}).label || '');
    if (m) [, port, token] = m;
    else await new Promise(r => setTimeout(r, 20));
  }
  assert.ok(port, 'el puente publicó su puerto');
});

function request({ method = 'POST', path = '/action', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const clean = Object.fromEntries(Object.entries(headers).filter(([, v]) => v !== undefined));
    const req = http.request({ host: '127.0.0.1', port, method, path, headers: clean }, res => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    if (body) req.end(JSON.stringify(body)); else req.end();
  });
}

const ok = extra => Object.assign({ origin: VSCODE_ORIGIN, 'x-ijt-token': token, 'content-type': 'application/json' }, extra);

test('la ventana de VS Code con el token: acepta y devuelve su origen en CORS (no "*")', async () => {
  const r = await request({ headers: ok(), body: { op: 'closePanel' } });
  assert.equal(r.status, 202);
  assert.equal(r.headers['access-control-allow-origin'], VSCODE_ORIGIN);
});

test('preflight CORS de la ventana de VS Code (sin token): permitido', async () => {
  const r = await request({ method: 'OPTIONS', headers: { origin: VSCODE_ORIGIN, 'access-control-request-headers': 'x-ijt-token' } });
  assert.equal(r.status, 204);
  assert.equal(r.headers['access-control-allow-origin'], VSCODE_ORIGIN);
});

test('una página web (otro origen) es rechazada aunque tenga el token', async () => {
  const r = await request({ headers: ok({ origin: 'https://evil.example' }), body: { op: 'closePanel' } });
  assert.equal(r.status, 403);
  assert.equal(r.headers['access-control-allow-origin'], undefined);
});

test('preflight de una página web: rechazado', async () => {
  const r = await request({ method: 'OPTIONS', headers: { origin: 'https://evil.example' } });
  assert.equal(r.status, 403);
});

test('DNS rebinding (Host distinto de 127.0.0.1:puerto): rechazado', async () => {
  const r = await request({ headers: ok({ host: `evil.example:${port}` }), body: { op: 'closePanel' } });
  assert.equal(r.status, 403);
});

test('sin token o con token incorrecto: rechazado', async () => {
  assert.equal((await request({ headers: ok({ 'x-ijt-token': undefined }), body: { op: 'closePanel' } })).status, 403);
  assert.equal((await request({ headers: ok({ 'x-ijt-token': 'f'.repeat(token.length) }), body: { op: 'closePanel' } })).status, 403);
  assert.equal((await request({ headers: ok({ 'x-ijt-token': 'corto' }), body: { op: 'closePanel' } })).status, 403);
});

test('solo acciones propias: "constructor", "toString" o desconocidas dan 400', async () => {
  for (const op of ['constructor', 'toString', '__proto__', 'noExiste', 42]) {
    const r = await request({ headers: ok(), body: { op } });
    assert.equal(r.status, 400, `op ${String(op)}`);
  }
});

test('el puerto y el token también se publican en el ⋮ (con MultiGit el botón de rama no los lleva)', () => {
  const more = mock.writes.includes('ijt.tw.more.accessibilityInformation');
  assert.ok(more);
});

test.after(() => setImmediate(() => process.exit(0))); // el servidor HTTP mantiene vivo el proceso

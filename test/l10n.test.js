// Traducciones: cada texto de la interfaz tiene su versión en español, y el manifiesto sus dos idiomas.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SOURCES = ['extension.js', 'menus.js', 'toolbar.js', 'bridge.js', 'statusbar.js', 'pins.js', 'injection.js'];

// Primer argumento literal de cada t('…') / t("…").
function messages() {
  const out = new Set();
  const re = /\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1/g;
  for (const f of SOURCES) {
    for (const m of read(f).matchAll(re)) out.add(m[2].replace(/\\(['"\\])/g, '$1'));
  }
  return out;
}

test('cada texto t(…) del código está traducido en l10n/bundle.l10n.es.json', () => {
  const bundle = JSON.parse(read('l10n/bundle.l10n.es.json'));
  const missing = [...messages()].filter(m => !(m in bundle));
  assert.deepEqual(missing, []);
});

test('el diccionario español no tiene textos que ya no se usan', () => {
  const used = messages();
  const unused = Object.keys(JSON.parse(read('l10n/bundle.l10n.es.json'))).filter(k => !used.has(k));
  assert.deepEqual(unused, []);
});

test('cada %clave% del manifiesto existe en package.nls.json (inglés) y package.nls.es.json', () => {
  const keys = [...read('package.json').matchAll(/"%([^%"]+)%"/g)].map(m => m[1]);
  assert.ok(keys.length > 10);
  for (const file of ['package.nls.json', 'package.nls.es.json']) {
    const nls = JSON.parse(read(file));
    assert.deepEqual(keys.filter(k => !(k in nls)), [], file);
  }
});

test('el manifiesto apunta a la carpeta de traducciones', () => {
  assert.equal(JSON.parse(read('package.json')).l10n, './l10n');
});

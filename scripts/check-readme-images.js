#!/usr/bin/env node
// Falla si alguna imagen local referenciada en README.md / README.es.md no existe (antes de publicar).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const missing = [];
for (const readme of ['README.md', 'README.es.md']) {
  const text = fs.readFileSync(path.join(root, readme), 'utf8');
  for (const [, src] of text.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) {
    if (/^https?:/.test(src)) continue;
    if (!fs.existsSync(path.join(root, src))) missing.push(`${readme}: ${src}`);
  }
}
if (missing.length) {
  console.error('Faltan imágenes del README (ver media/screenshots/SHOTS.md):\n  ' + missing.join('\n  '));
  process.exit(1);
}
console.log('Imágenes del README: OK');

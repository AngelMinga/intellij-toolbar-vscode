// Barra de título (titlebar-inject.js) con Custom CSS and JS Loader (be5invis.vscode-custom-css):
//  - Primera vez: ofrece activarla (instala el loader si falta, añade el script a vscode_custom_css.imports
//    y lo inyecta). Nunca se toca la instalación de VS Code sin que la persona lo acepte.
//  - El script se copia a una ruta fija (globalStorage): la carpeta de la extensión cambia con cada versión
//    y el import dejaría de existir al actualizar. Si la versión nueva trae otro script, se reinyecta.
//  - Tras cada actualización de VS Code (que reemplaza workbench.html y borra la inyección) se reactiva sola.
//  - "Quitar la barra de título" deshace todo.
// Se puede apagar con "intellijToolbar.autoEnableInjection": false.
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');

const LOADER_ID = 'be5invis.vscode-custom-css';
const MARKER = 'VSCODE-CUSTOM-CSS-START';
const SCRIPT = 'titlebar-inject.js';
const TRIED_KEY = 'ijt.injectionTried';
const ONBOARD_KEY = 'ijt.injectionOnboarding'; // 'never' = no volver a preguntar
const isMac = process.platform === 'darwin';

// Mismas rutas candidatas que el loader (v1.102+ en electron-browser; antes, electron-sandbox).
function workbenchHtml() {
  const base = path.join(vscode.env.appRoot, 'out', 'vs', 'code');
  for (const dir of ['electron-browser/workbench', 'electron-browser', 'electron-sandbox/workbench', 'electron-sandbox']) {
    for (const name of ['workbench.html', 'workbench.esm.html']) {
      const p = path.join(base, dir, name);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

function injected(html) {
  try { return fs.readFileSync(html, 'utf8').includes(MARKER); } catch { return false; }
}

const imports = () => vscode.workspace.getConfiguration('vscode_custom_css').get('imports') || [];
const isOurs = u => String(u).endsWith('/' + SCRIPT);
const stablePath = ctx => path.join(ctx.globalStorageUri.fsPath, SCRIPT);
const stableUrl = ctx => pathToFileURL(stablePath(ctx)).href;

/** Copia el script de esta versión a la ruta fija. Devuelve true si cambió. */
function syncStableCopy(ctx) {
  const src = path.join(ctx.extensionPath, SCRIPT);
  if (!fs.existsSync(src)) return false; // desarrollo sin el script empaquetado
  const content = fs.readFileSync(src, 'utf8');
  const dst = stablePath(ctx);
  let old = null;
  try { old = fs.readFileSync(dst, 'utf8'); } catch { /* primera vez */ }
  if (old === content) return false;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, content);
  return true;
}

// El parche se ve solo al arrancar de cero (Reload Window no basta). En macOS se cierra VS Code y un
// proceso aparte lo vuelve a abrir; en Windows y Linux se pide cerrarlo y abrirlo a mano.
function restartVSCode() {
  const app = path.resolve(vscode.env.appRoot, '..', '..', '..'); // …/Visual Studio Code.app
  if (isMac && app.endsWith('.app')) {
    const pid = process.ppid;
    const script = `while kill -0 ${pid} 2>/dev/null; do sleep 0.5; done; sleep 1; open "${app}"`;
    spawn('/bin/sh', ['-c', script], { detached: true, stdio: 'ignore' }).unref();
  }
  vscode.commands.executeCommand('workbench.action.quit');
}

async function askRestart(text) {
  const btn = isMac ? 'Reiniciar VS Code' : 'Cerrar VS Code';
  const extra = isMac ? '' : ' Ciérralo y vuelve a abrirlo.';
  if ((await vscode.window.showInformationMessage(text + extra, btn, 'Más tarde')) === btn) restartVSCode();
}

const permissionHint = () => isMac
  ? 'Si macOS lo bloqueó, activa Visual Studio Code en Ajustes del Sistema → Privacidad y seguridad → Gestión de apps y reintenta.'
  : 'VS Code necesita permiso de escritura en su carpeta de instalación (en Linux, p. ej. instalado con snap, puede no ser posible).';

/** Espera a que una extensión recién instalada esté disponible. */
function waitForExtension(id, ms) {
  if (vscode.extensions.getExtension(id)) return Promise.resolve(true);
  return new Promise(resolve => {
    const sub = vscode.extensions.onDidChange(() => {
      if (vscode.extensions.getExtension(id)) { sub.dispose(); clearTimeout(t); resolve(true); }
    });
    const t = setTimeout(() => { sub.dispose(); resolve(false); }, ms);
  });
}

/** Activa la barra de título: loader, import en la ruta fija e inyección. */
async function enable(ctx) {
  if (!vscode.extensions.getExtension(LOADER_ID)) {
    await vscode.commands.executeCommand('workbench.extensions.installExtension', LOADER_ID);
    if (!(await waitForExtension(LOADER_ID, 30000))) {
      vscode.window.showWarningMessage('IntelliJ Toolbar: no se pudo instalar Custom CSS and JS Loader. Instálalo desde Extensiones y vuelve a ejecutar «Activar la barra de título».');
      return;
    }
  }
  syncStableCopy(ctx);
  const list = imports();
  if (!list.some(isOurs)) {
    await vscode.workspace.getConfiguration('vscode_custom_css').update('imports', [...list, stableUrl(ctx)], vscode.ConfigurationTarget.Global);
  }
  await ctx.globalState.update(TRIED_KEY, vscode.version);
  await vscode.commands.executeCommand('extension.installCustomCSS');
  const html = workbenchHtml();
  if (html && injected(html)) {
    await askRestart('IntelliJ Toolbar: barra de título activada. Reinicia VS Code para verla. ' +
      'Si aparece "installation appears to be corrupt", es por la inyección: elige "Don\'t Show Again".');
  } else {
    vscode.window.showWarningMessage('IntelliJ Toolbar: no se pudo inyectar la barra de título. ' + permissionHint());
  }
}

/** Quita la barra de título: el import propio y, si no queda ninguno, la inyección entera. */
async function disable() {
  const list = imports();
  const rest = list.filter(u => !isOurs(u));
  if (rest.length !== list.length) {
    await vscode.workspace.getConfiguration('vscode_custom_css').update('imports', rest, vscode.ConfigurationTarget.Global);
  }
  if (!vscode.extensions.getExtension(LOADER_ID)) return;
  await vscode.commands.executeCommand(rest.length ? 'extension.updateCustomCSS' : 'extension.uninstallCustomCSS');
  await askRestart('IntelliJ Toolbar: barra de título quitada. Reinicia VS Code para ver la ventana normal.');
}

async function check(ctx) {
  if (!vscode.workspace.getConfiguration('intellijToolbar').get('autoEnableInjection', true)) return;
  const ours = imports().find(isOurs);

  // Nunca activada: se ofrece (una vez por versión del plugin, salvo "No volver a preguntar").
  if (!ours) {
    const asked = ctx.globalState.get(ONBOARD_KEY);
    const version = ctx.extension ? ctx.extension.packageJSON.version : '';
    if (asked === 'never' || asked === version) return;
    await ctx.globalState.update(ONBOARD_KEY, version);
    const btn = await vscode.window.showInformationMessage(
      'IntelliJ Toolbar: ¿activar la barra de título estilo IntelliJ (proyecto, rama, Run, columnas de ventanas)? ' +
      'Usa la extensión Custom CSS and JS Loader, que inyecta un script en VS Code (se puede quitar cuando quieras).',
      'Activar', 'Ahora no', 'No volver a preguntar');
    if (btn === 'Activar') await enable(ctx);
    else if (btn === 'No volver a preguntar') await ctx.globalState.update(ONBOARD_KEY, 'never');
    return;
  }
  if (!vscode.extensions.getExtension(LOADER_ID)) return;
  const html = workbenchHtml();
  if (!html) return;

  // Versión nueva del plugin con otro script: actualizar la copia y la inyección. (Si el import apunta a
  // otra ruta, p. ej. el repositorio de desarrollo, esa copia no se usa y no se toca nada.)
  if (ours === stableUrl(ctx) && syncStableCopy(ctx) && injected(html)) {
    await vscode.commands.executeCommand('extension.updateCustomCSS');
    await askRestart('IntelliJ Toolbar se actualizó. Reinicia VS Code para usar la nueva barra de título.');
    return;
  }

  if (injected(html)) return;

  // Un intento automático por versión de VS Code; si falló (p. ej. sin permiso para escribir en la app),
  // no se insiste en cada arranque: se ofrece reintentar.
  if (ctx.globalState.get(TRIED_KEY) === vscode.version) {
    const btn = await vscode.window.showWarningMessage(
      'IntelliJ Toolbar: la barra de título no está inyectada. ' + permissionHint(), 'Reintentar');
    if (btn !== 'Reintentar') return;
  }
  await ctx.globalState.update(TRIED_KEY, vscode.version);
  await vscode.commands.executeCommand('extension.installCustomCSS');
  if (injected(html)) {
    await askRestart('IntelliJ Toolbar reactivó la barra de título (Custom CSS and JS). Reinicia VS Code para verla. ' +
      'Si aparece "installation appears to be corrupt", elige "Don\'t Show Again".');
  } else {
    vscode.window.showWarningMessage('IntelliJ Toolbar: no se pudo reactivar la barra de título. ' + permissionHint());
  }
}

function register(ctx) {
  // Un poco después del arranque, para que el loader ya esté activo y no compita con el inicio.
  const t = setTimeout(() => check(ctx).catch(e => console.error('[intellij-toolbar] injection', e)), 3000);
  ctx.subscriptions.push({ dispose: () => clearTimeout(t) });
}

module.exports = { register, enable, disable, check };

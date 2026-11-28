// Barra de título (titlebar-inject.js) con Custom CSS and JS Loader (be5invis.vscode-custom-css):
//  - Primera vez: ofrece activarla (instala el loader si falta, añade el script a vscode_custom_css.imports
//    y lo inyecta). Nunca se toca la instalación de VS Code sin que la persona lo acepte.
//  - El script se copia a una ruta fija (globalStorage): la carpeta de la extensión cambia con cada versión
//    y el import dejaría de existir al actualizar. Si la versión nueva trae otro script, se reinyecta.
//  - Tras cada actualización de VS Code (que reemplaza workbench.html y borra la inyección) se reactiva sola.
//  - "Quitar la barra de título" deshace todo.
// Se puede apagar con "intellijToolbar.autoEnableInjection": false.
const vscode = require('vscode');
// Textos en inglés; la traducción al español está en l10n/bundle.l10n.es.json.
const t = (...args) => vscode.l10n.t(...args);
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
  const btn = isMac ? t('Restart VS Code') : t('Close VS Code');
  const extra = isMac ? '' : ' ' + t('Close it and open it again.');
  if ((await vscode.window.showInformationMessage(text + extra, btn, t('Later'))) === btn) restartVSCode();
}

const permissionHint = () => isMac
  ? t('If macOS blocked it, enable Visual Studio Code in System Settings → Privacy & Security → App Management and try again.')
  : t('VS Code needs write access to its installation folder (on Linux, e.g. when installed with snap, it may not be possible).');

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
      vscode.window.showWarningMessage(t('IntelliJ Toolbar: could not install Custom CSS and JS Loader. Install it from Extensions and run "Enable the IntelliJ-style title bar" again.'));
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
    await askRestart(t('IntelliJ Toolbar: title bar enabled. Restart VS Code to see it. If "installation appears to be corrupt" shows up, it is caused by the injection: choose "Don\'t Show Again".'));
  } else {
    vscode.window.showWarningMessage(t('IntelliJ Toolbar: could not inject the title bar.') + ' ' + permissionHint());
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
  await askRestart(t('IntelliJ Toolbar: title bar removed. Restart VS Code to see the standard window.'));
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
      t('IntelliJ Toolbar: enable the IntelliJ-style title bar (project, branch, Run, tool window bars)? It uses the Custom CSS and JS Loader extension, which injects a script into VS Code (you can remove it at any time).'),
      t('Enable'), t('Not Now'), t("Don't Ask Again"));
    if (btn === t('Enable')) await enable(ctx);
    else if (btn === t("Don't Ask Again")) await ctx.globalState.update(ONBOARD_KEY, 'never');
    return;
  }
  if (!vscode.extensions.getExtension(LOADER_ID)) return;
  const html = workbenchHtml();
  if (!html) return;

  // Versión nueva del plugin con otro script: actualizar la copia y la inyección. (Si el import apunta a
  // otra ruta, p. ej. el repositorio de desarrollo, esa copia no se usa y no se toca nada.)
  if (ours === stableUrl(ctx) && syncStableCopy(ctx) && injected(html)) {
    await vscode.commands.executeCommand('extension.updateCustomCSS');
    await askRestart(t('IntelliJ Toolbar was updated. Restart VS Code to use the new title bar.'));
    return;
  }

  if (injected(html)) return;

  // Un intento automático por versión de VS Code; si falló (p. ej. sin permiso para escribir en la app),
  // no se insiste en cada arranque: se ofrece reintentar.
  if (ctx.globalState.get(TRIED_KEY) === vscode.version) {
    const btn = await vscode.window.showWarningMessage(
      t('IntelliJ Toolbar: the title bar is not injected.') + ' ' + permissionHint(), t('Retry'));
    if (btn !== t('Retry')) return;
  }
  await ctx.globalState.update(TRIED_KEY, vscode.version);
  await vscode.commands.executeCommand('extension.installCustomCSS');
  if (injected(html)) {
    await askRestart(t('IntelliJ Toolbar re-enabled the title bar (Custom CSS and JS). Restart VS Code to see it. If "installation appears to be corrupt" shows up, choose "Don\'t Show Again".'));
  } else {
    vscode.window.showWarningMessage(t('IntelliJ Toolbar: could not re-enable the title bar.') + ' ' + permissionHint());
  }
}

function register(ctx) {
  // Un poco después del arranque, para que el loader ya esté activo y no compita con el inicio.
  const t = setTimeout(() => check(ctx).catch(e => console.error('[intellij-toolbar] injection', e)), 3000);
  ctx.subscriptions.push({ dispose: () => clearTimeout(t) });
}

module.exports = { register, enable, disable, check };

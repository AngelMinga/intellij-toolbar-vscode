const vscode = require('vscode');
const menus = require('./menus');

const KEY = 'ijt.selectedConfig';

function getFolder() {
  const ed = vscode.window.activeTextEditor;
  if (ed) {
    const f = vscode.workspace.getWorkspaceFolder(ed.document.uri);
    if (f) return f;
  }
  return vscode.workspace.workspaceFolders?.[0];
}

function getConfigs(folder) {
  const launch = vscode.workspace.getConfiguration('launch', folder?.uri);
  const configs = launch.get('configurations') || [];
  const compounds = launch.get('compounds') || [];
  return [...configs.map(c => c.name), ...compounds.map(c => c.name)].filter(Boolean);
}

async function pickConfig(ctx) {
  const folder = getFolder();
  const names = getConfigs(folder);
  const current = ctx.workspaceState.get(KEY);
  const items = [
    { label: '$(file-code) Archivo actual (sin launch.json)', value: '' },
    ...names.map(n => ({ label: (n === current ? '$(check) ' : '$(circle-large-outline) ') + n, value: n })),
    { label: '$(add) Editar launch.json…', value: '__edit__' }
  ];
  const pick = await vscode.window.showQuickPick(items, {
    placeHolder: current ? `Configuración actual: ${current}` : 'Selecciona la configuración de Run/Debug'
  });
  if (!pick) return undefined;
  if (pick.value === '__edit__') {
    await vscode.commands.executeCommand('workbench.action.debug.configure');
    return undefined;
  }
  await ctx.workspaceState.update(KEY, pick.value);
  return pick.value;
}

async function launch(ctx, noDebug) {
  const folder = getFolder();
  let name = ctx.workspaceState.get(KEY);
  const names = getConfigs(folder);
  if (name && !names.includes(name)) name = undefined;
  if (name === undefined && names.length > 1) {
    name = await pickConfig(ctx);
    if (name === undefined) return;
  } else if (name === undefined && names.length === 1) {
    name = names[0];
  }
  if (name) {
    await vscode.debug.startDebugging(folder, name, { noDebug });
  } else {
    // Sin configuración: usa el debugger por defecto del archivo actual (Dart/Flutter, Node, etc.)
    await vscode.commands.executeCommand(noDebug ? 'workbench.action.debug.run' : 'workbench.action.debug.start');
  }
}

// ---- Vista: "intellij" (barra de título, columnas de ventanas, islas…) o "vscode" (la normal).
// Toda la UI de la vista IntelliJ (items de la barra de estado, puente, listeners) vive en un ámbito
// propio que se crea y se desecha al cambiar de vista, sin recargar la ventana. titlebar-inject.js se
// entera por el aria-label del item "ijt.mode" ("[ijt-mode:intellij|vscode]") y quita o pone lo suyo.
const LAYOUT_SETTING = 'layout';
const getLayout = () =>
  vscode.workspace.getConfiguration('intellijToolbar').get(LAYOUT_SETTING, 'intellij') === 'vscode' ? 'vscode' : 'intellij';

/** Ámbito con la forma de ExtensionContext que usan los módulos; dispose() lo deshace todo. */
function makeScope(ctx) {
  const subs = [];
  let dead = false;
  const disposeOne = d => { try { d.dispose(); } catch (e) { console.error('[intellij-toolbar] dispose', e); } };
  return {
    globalState: ctx.globalState,
    workspaceState: ctx.workspaceState,
    extension: ctx.extension,
    extensionPath: ctx.extensionPath,
    globalStorageUri: ctx.globalStorageUri,
    // Lo que llegue después de desecharlo (p. ej. un .then tardío) se desecha en el acto.
    subscriptions: { push: (...ds) => { if (dead) ds.forEach(disposeOne); else subs.push(...ds); return subs.length; } },
    dispose() { dead = true; subs.splice(0).reverse().forEach(disposeOne); }
  };
}

function activate(ctx) {
  const toolbar = require('./toolbar');
  const pins = require('./pins');
  const injection = require('./injection');
  pins.init(ctx);

  let ui = null;
  const startUi = () => {
    if (ui) return;
    ui = makeScope(ctx);
    toolbar.register(ui);
    require('./statusbar').register(ui);
    // ⋮ More Tool Windows y las ventanas fijadas en la columna izquierda.
    pins.register(ui);
    const items = menus.registerStatus(ui);
    require('./bridge').start(ui, items.branch);
    // Reactiva sola la inyección de la barra de título si una actualización de VS Code la borró.
    injection.register(ui);
  };
  const stopUi = () => { if (ui) { ui.dispose(); ui = null; } };

  // Botón para cambiar de vista. En la vista IntelliJ titlebar-inject.js lo oculta (está en ⚙ → Vista);
  // en la normal queda en la barra de estado para volver.
  const modeItem = vscode.window.createStatusBarItem('ijt.mode', vscode.StatusBarAlignment.Right, -1000);
  modeItem.name = 'IntelliJ Toolbar: Vista';
  modeItem.command = 'ijt.toggleLayout';
  ctx.subscriptions.push(modeItem);

  let applied = null;
  const applyLayout = () => {
    const layout = getLayout();
    if (layout === applied) return;
    applied = layout;
    const ij = layout === 'intellij';
    modeItem.text = ij ? '$(layout)' : '$(layout) IntelliJ';
    modeItem.tooltip = ij ? 'Cambiar a la vista normal de VS Code' : 'Cambiar a la vista IntelliJ';
    // Primero el aviso al inject y después los items: así, al ver desaparecer o aparecer los items, ya sabe la vista.
    modeItem.accessibilityInformation = { label: `${modeItem.tooltip} [ijt-mode:${layout}]`, role: 'button' };
    modeItem.show();
    ij ? startUi() : stopUi();
  };

  // Cada vista recuerda su tema de color: al volver a una, vuelve su tema.
  const THEME_KEY = l => `ijt.layoutTheme.${l}`;
  const toggleLayout = async () => {
    const from = getLayout();
    const to = from === 'intellij' ? 'vscode' : 'intellij';
    const wb = vscode.workspace.getConfiguration('workbench');
    await ctx.globalState.update(THEME_KEY(from), wb.get('colorTheme'));
    await vscode.workspace.getConfiguration('intellijToolbar').update(LAYOUT_SETTING, to, vscode.ConfigurationTarget.Global);
    const theme = ctx.globalState.get(THEME_KEY(to));
    if (theme && theme !== wb.get('colorTheme')) await wb.update('colorTheme', theme, vscode.ConfigurationTarget.Global);
  };

  ctx.subscriptions.push(
    { dispose: stopUi },
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration(`intellijToolbar.${LAYOUT_SETTING}`)) applyLayout(); })
  );

  // En una sesión Dart/Flutter usa el comando de Flutter; en cualquier otra, el restart del debugger.
  const flutterOrRestart = cmd => () =>
    toolbar.exec(toolbar.isDartSession(vscode.debug.activeDebugSession) ? cmd : 'workbench.action.debug.restart');

  const reg = (id, fn) => ctx.subscriptions.push(vscode.commands.registerCommand(id, fn));
  reg('ijt.toggleLayout', toggleLayout);
  reg('ijt.enableInjection', () => injection.enable(ctx));
  reg('ijt.disableInjection', () => injection.disable());
  reg('ijt.moreToolWindows', () => pins.menu());
  reg('ijt.more', () => toolbar.moreMenu());
  reg('ijt.settings', () => toolbar.settingsMenu());
  reg('ijt.hotReload', flutterOrRestart('flutter.hotReload'));
  reg('ijt.branch', () => menus.pickBranch());
  reg('ijt.projects', () => menus.pickProject());
  applyLayout();
  reg('ijt.device', async () => {
    try { await vscode.commands.executeCommand('flutter.selectDevice'); }
    catch { vscode.window.showWarningMessage('Necesitas la extensión Flutter/Dart para seleccionar device.'); }
  });
  reg('ijt.config', () => pickConfig(ctx));
  reg('ijt.run', () => launch(ctx, true));
  reg('ijt.debug', () => launch(ctx, false));
  reg('ijt.stop', () => vscode.commands.executeCommand('workbench.action.debug.stop'));
  reg('ijt.hotRestart', flutterOrRestart('flutter.hotRestart'));
}

function deactivate() {}

module.exports = { activate, deactivate };

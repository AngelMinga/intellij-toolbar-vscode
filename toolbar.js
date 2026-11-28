// Botones extra del lado derecho estilo IntelliJ: Hot Reload, Hot Restart, "más" (⋮), buscar (lupa) y ajustes (⚙).
// Se crean como items de la barra de estado; titlebar-inject.js los mueve a la barra de título.
const vscode = require('vscode');
// Textos en inglés; la traducción al español está en l10n/bundle.l10n.es.json.
const t = (...args) => vscode.l10n.t(...args);
const { updateItem } = require('./menus');

const { Left: L, Right: R } = vscode.StatusBarAlignment;

/** Crea un item de la barra de estado y lo añade a `ctx.subscriptions`. */
function statusItem(ctx, align, id, name, priority, text, tooltip, command) {
  const it = vscode.window.createStatusBarItem(id, align, priority);
  it.name = `IntelliJ Toolbar: ${name}`;
  it.text = text;
  it.tooltip = tooltip;
  it.command = command;
  ctx.subscriptions.push(it);
  return it;
}

function isDartSession(s) {
  return !!s && (s.type === 'dart' || s.type === 'flutter');
}

// Device, configuración, Run, Debug y Stop los aporta la extensión "run-configurations"
// (angelminga.run-configurations); aquí solo quedan los extras que esa extensión no tiene.
function register(ctx) {
  const item = (...a) => statusItem(ctx, R, ...a);
  const reload = item('ijt.reloadBtn', 'Hot Reload', 10009, '$(zap)', 'Hot Reload', 'ijt.hotReload');
  const restart = item('ijt.restartBtn', 'Hot Restart', 10008, '$(debug-restart)', 'Hot Restart', 'ijt.hotRestart');
  const more = item('ijt.moreBtn', t('More Actions'), 10004, '$(kebab-vertical)', t('More Actions'), 'ijt.more');
  // Lupa estilo IntelliJ: abre el mismo panel que el buscador del centro (Go to File, comandos, texto…).
  const search = item('ijt.searchBtn', t('Search'), 10003, '$(search)',
    t('Search: files, commands, text, symbols (⌘P)'), 'workbench.action.quickOpenWithModes');
  // Engranaje estilo IntelliJ ("IDE and Project Settings").
  const settings = item('ijt.settingsBtn', t('Settings'), 10002, '$(settings-gear)', t('Settings, keymap, extensions and theme'), 'ijt.settings');

  // Ventanas de herramientas de abajo (columna izquierda de IntelliJ): Run, Terminal, Problems, Git.
  // titlebar-inject.js las mueve al pie de la barra de actividad y marca la que está abierta.
  const tw = (...a) => statusItem(ctx, L, ...a);
  const toolWindows = [
    tw('ijt.tw.run', 'Run', 7, '$(play-circle)', 'Run (⌘4)', 'workbench.debug.action.toggleRepl'),
    tw('ijt.tw.terminal', 'Terminal', 6, '$(terminal)', 'Terminal (⌥F12)', 'workbench.action.terminal.toggleTerminal'),
    tw('ijt.tw.output', 'Output', 5, '$(output)', 'Output', 'workbench.action.output.toggleOutput'),
    tw('ijt.tw.problems', 'Problems', 4, '$(warning)', 'Problems (⌘6)', 'workbench.actions.view.toggleProblems')
  ];
  toolWindows.forEach(i => i.show());

  // TODO: la vista de Todo Tree se mueve (una vez) a la pestaña "TODO" del panel que declara esta extensión.
  const todo = tw('ijt.tw.todo', 'TODO', 3, '$(checklist)', 'TODO', 'workbench.view.extension.ijt-todo');
  const TODO_VIEW = 'todo-tree-view';
  if (vscode.extensions.getExtension('Gruntfuggly.todo-tree')) {
    todo.show();
    // VS Code registra el contenedor del package.json ("ijt-todo") con el id "workbench.view.extension.ijt-todo";
    // vscode.moveViews necesita ese id completo. Clave v2: la v1 se marcó sin haber movido nada.
    if (!ctx.globalState.get('ijt.todoMoved.v2')) {
      Promise.resolve(vscode.commands.executeCommand('vscode.moveViews', { viewIds: [TODO_VIEW], destinationId: 'workbench.view.extension.ijt-todo' }))
        .then(() => ctx.globalState.update('ijt.todoMoved.v2', true))
        .catch(e => console.error('[intellij-toolbar] moveViews', e));
    }
  }

  // Structure (⌘7 en IntelliJ): la vista Outline pasa (una vez) a su propio ícono en la columna izquierda,
  // contenedor "ijt-structure" del package.json. Si el usuario la vuelve a mover, no se insiste.
  if (!ctx.globalState.get('ijt.structureMoved.v1')) {
    Promise.resolve(vscode.commands.executeCommand('vscode.moveViews', { viewIds: ['outline'], destinationId: 'workbench.view.extension.ijt-structure' }))
      .then(() => ctx.globalState.update('ijt.structureMoved.v1', true))
      .catch(e => console.error('[intellij-toolbar] moveViews outline', e));
  }

  // Panel inferior a todo el ancho (debajo de las barras laterales), como las ventanas de abajo de IntelliJ.
  // Solo una vez: si el usuario cambia la alineación (View → Panel Alignment), se respeta.
  if (!ctx.globalState.get('ijt.panelJustify.v1')) {
    Promise.resolve(vscode.commands.executeCommand('workbench.action.alignPanelJustify'))
      .then(() => ctx.globalState.update('ijt.panelJustify.v1', true))
      .catch(e => console.error('[intellij-toolbar] alignPanelJustify', e));
  }

  // Git: la pestaña "MultiGit" del panel (contenedor multigit-panel); sin MultiGit, Source Control.
  const git = tw('ijt.tw.git', 'Git', 2, '$(source-control)', 'Git (⌘9)', 'workbench.view.extension.multigit-panel');
  // MultiGit cambió de publisher (angelminga → angelminga-multigit): se aceptan ambos ids.
  if (!['angelminga-multigit.multigit', 'angelminga.multigit'].some(id => vscode.extensions.getExtension(id))) {
    git.command = 'workbench.view.scm';
    git.tooltip = 'Source Control (⌘0)';
  }
  git.show();

  // Columna derecha (como IntelliJ): Notifications, Running Devices (PhonePane), Flutter Inspector y AI (Claude Code).
  // titlebar-inject.js las pone en una franja vertical a la derecha de la ventana.
  const has = id => !!vscode.extensions.getExtension(id);
  tw('ijt.rw.notifications', 'Notifications', 14, '$(bell)', 'Notifications', 'notifications.toggleList').show();
  if (has('angelminga.phonepane')) {
    tw('ijt.rw.devices', 'Running Devices', 13, '$(device-mobile)', 'Running Devices (PhonePane)', 'workbench.view.extension.phonePaneRight').show();
  }
  if (has('Dart-Code.dart-code')) {
    tw('ijt.rw.inspector', 'Flutter Inspector', 12, '$(inspect)', 'Flutter Inspector (DevTools)', 'dart.openDevToolsInspector').show();
  }
  if (has('anthropic.claude-code')) {
    // En la barra lateral derecha (no en una pestaña del editor), como la ventana AI de IntelliJ: así el
    // segundo clic la oculta (titlebar-inject.js cierra la barra auxiliar) y la conversación se conserva.
    tw('ijt.rw.ai', 'AI', 11, '$(sparkle)', 'Claude Code', 'claude-vscode.sidebar.open').show();
  }

  // Widget de inspecciones (arriba a la derecha del editor, como IntelliJ): errores y warnings del archivo activo.
  const inspections = tw('ijt.inspections', 'Inspections', 1, '$(check)', 'Problems (⌘6)', 'workbench.actions.view.problems');
  const refreshInspections = () => {
    const ed = vscode.window.activeTextEditor;
    if (!ed) { updateItem(inspections, { visible: false }); return; }
    let errors = 0, warnings = 0, infos = 0;
    for (const d of vscode.languages.getDiagnostics(ed.document.uri)) {
      if (d.severity === vscode.DiagnosticSeverity.Error) errors++;
      else if (d.severity === vscode.DiagnosticSeverity.Warning) warnings++;
      else infos++;
    }
    const parts = [];
    if (errors) parts.push(`$(error) ${errors}`);
    if (warnings) parts.push(`$(warning) ${warnings}`);
    if (infos) parts.push(`$(info) ${infos}`);
    updateItem(inspections, {
      text: parts.length ? parts.join('  ') : '$(check)',
      tooltip: parts.length
        ? t('{0} errors, {1} warnings, {2} infos in this file (click: Problems)', errors, warnings, infos)
        : t('No problems in this file')
    });
  };
  // Mientras se escribe, el servidor de lenguaje publica diagnósticos varias veces por segundo:
  // se agrupan en un solo recuento cada 150 ms.
  let inspectionsTimer;
  const scheduleInspections = () => {
    clearTimeout(inspectionsTimer);
    inspectionsTimer = setTimeout(refreshInspections, 150);
  };
  ctx.subscriptions.push(
    vscode.languages.onDidChangeDiagnostics(e => {
      const ed = vscode.window.activeTextEditor;
      if (!ed) return;
      const uri = ed.document.uri.toString();
      if (e.uris.some(u => u.toString() === uri)) scheduleInspections();
    }),
    vscode.window.onDidChangeActiveTextEditor(scheduleInspections),
    { dispose: () => clearTimeout(inspectionsTimer) }
  );
  refreshInspections();

  const sessions = new Set();

  // ⋮, lupa y ⚙ siempre visibles: se muestran una vez. Hot Reload/Restart, con updateItem: cada show(),
  // hide() o tooltip repinta el botón aunque no cambie, y las sesiones de debug van y vienen a menudo.
  more.show();
  search.show();
  settings.show();
  const refreshButtons = () => {
    const running = sessions.size > 0;
    const dartRunning = [...sessions].some(isDartSession);
    updateItem(reload, { visible: dartRunning });
    updateItem(restart, { visible: running, tooltip: dartRunning ? 'Hot Restart' : 'Restart' });
  };

  for (const s of [vscode.debug.activeDebugSession].filter(Boolean)) sessions.add(s);
  ctx.subscriptions.push(
    vscode.debug.onDidStartDebugSession(s => { sessions.add(s); refreshButtons(); }),
    vscode.debug.onDidTerminateDebugSession(s => { sessions.delete(s); refreshButtons(); })
  );

  refreshButtons();
}

async function exec(cmd, ...args) {
  try { return await vscode.commands.executeCommand(cmd, ...args); }
  catch (e) { vscode.window.showErrorMessage(t('Could not run {0}: {1}', cmd, e && e.message ? e.message : String(e))); }
}

async function hasCommand(cmd) {
  const cmds = await vscode.commands.getCommands(true);
  return cmds.includes(cmd);
}

async function moreMenu() {
  const flutter = await hasCommand('flutter.selectDevice');
  const S = vscode.QuickPickItemKind.Separator;
  const items = [];
  if (flutter) {
    items.push(
      { label: 'Flutter', kind: S },
      { label: '$(zap) Hot Reload', cmd: 'flutter.hotReload' },
      { label: '$(debug-restart) Hot Restart', cmd: 'flutter.hotRestart' },
      { label: '$(tools) Open DevTools', cmd: 'flutter.openDevTools' },
      { label: '$(device-mobile) Select Device…', cmd: 'flutter.selectDevice' },
      { label: '$(dashboard) Run in Profile Mode', cmd: 'flutter.runProfileMode' },
      { label: '$(plug) Attach to Flutter on Device', cmd: 'flutter.attach' },
      { label: t('Project'), kind: S },
      { label: '$(package) Get Packages', cmd: 'flutter.packages.get' },
      { label: '$(arrow-circle-up) Upgrade Packages', cmd: 'flutter.packages.upgrade' },
      { label: '$(trash) Clean Project', cmd: 'flutter.clean' }
    );
  }
  const runConfigs = await hasCommand('runConfigurations.edit');
  items.push(
    { label: 'Run / Debug', kind: S },
    runConfigs
      ? { label: '$(gear) Edit Configurations…', cmd: 'runConfigurations.edit' }
      : { label: '$(gear) Edit Configurations… (launch.json)', cmd: 'workbench.action.debug.configure' },
    { label: '$(debug-console) Debug Console', cmd: 'workbench.debug.action.toggleRepl' },
    { label: '$(debug-breakpoint-unverified) Breakpoints', cmd: 'workbench.debug.action.focusBreakpointsView' }
  );
  const pick = await vscode.window.showQuickPick(items, { placeHolder: t('More Actions') });
  if (pick && pick.cmd) await exec(pick.cmd);
}

async function settingsMenu() {
  const S = vscode.QuickPickItemKind.Separator;
  const items = [
    { label: '$(settings-gear) Settings…', description: '⌘,', cmd: 'workbench.action.openSettings' },
    { label: '$(json) Settings (JSON)', cmd: 'workbench.action.openSettingsJson' },
    { label: '$(keyboard) Keymap…', cmd: 'workbench.action.openGlobalKeybindings' },
    { label: '$(json) Keymap (JSON)', cmd: 'workbench.action.openGlobalKeybindingsFile' },
    { label: '$(extensions) Plugins…', description: t('Extensions'), cmd: 'workbench.view.extensions' },
    { label: t('Appearance'), kind: S },
    { label: '$(symbol-color) Theme…', cmd: 'workbench.action.selectTheme' },
    { label: '$(file-media) File Icon Theme…', cmd: 'workbench.action.selectIconTheme' },
    { label: '$(zoom-in) Zoom In', cmd: 'workbench.action.zoomIn' },
    { label: '$(zoom-out) Zoom Out', cmd: 'workbench.action.zoomOut' },
    { label: 'IntelliJ Toolbar', kind: S },
    { label: t('$(layout) Switch to the standard VS Code view'), description: t('switch back with the status bar button'), cmd: 'ijt.toggleLayout' },
    { label: '$(refresh) Reload Custom CSS and JS', description: t('after editing titlebar-inject.js'), cmd: 'extension.updateCustomCSS' },
    { label: t('$(close) Remove the title bar'), description: t('restores the default VS Code window'), cmd: 'ijt.disableInjection' },
    { label: '$(account) Profiles…', cmd: 'workbench.profiles.actions.manageProfiles' },
    { label: '$(cloud-download) Check for Updates…', cmd: 'update.checkForUpdate' }
  ];
  const pick = await vscode.window.showQuickPick(items, { placeHolder: t('Settings') });
  if (pick && pick.cmd) await exec(pick.cmd);
}

module.exports = { register, moreMenu, settingsMenu, exec, isDartSession };

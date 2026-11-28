// Menús estilo IntelliJ: proyectos recientes y ramas Git.
const vscode = require('vscode');
// Textos en inglés; la traducción al español está en l10n/bundle.l10n.es.json.
const t = (...args) => vscode.l10n.t(...args);
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

const SEP = vscode.QuickPickItemKind.Separator;
const HOME = os.homedir();

function tilde(p) {
  return p && p.startsWith(HOME) ? '~' + p.slice(HOME.length) : p;
}

function toUri(u) {
  if (!u) return undefined;
  if (u instanceof vscode.Uri) return u;
  try {
    return vscode.Uri.from({ scheme: u.scheme || 'file', authority: u.authority || '', path: u.path || '', query: u.query || '', fragment: u.fragment || '' });
  } catch { return undefined; }
}

function initials(name) {
  const parts = name.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  const camel = name.match(/[A-Z]/g);
  if (camel && camel.length >= 2) return (camel[0] + camel[1]).toUpperCase();
  return (name[0] || '?').toUpperCase();
}

function runCmd(cmd, ...args) {
  return Promise.resolve(vscode.commands.executeCommand(cmd, ...args)).catch(err =>
    vscode.window.showErrorMessage(t('Could not run {0}: {1}', cmd, err && err.message ? err.message : String(err))));
}

// ---------------------------------------------------------------- Proyectos

async function pickProject() {
  let recent = { workspaces: [] };
  try { recent = await vscode.commands.executeCommand('_workbench.getRecentlyOpened') || recent; } catch { /* API interna no disponible */ }

  const openPaths = new Set((vscode.workspace.workspaceFolders || []).map(f => f.uri.toString()));
  const items = [
    { label: '$(add) New Window', action: () => runCmd('workbench.action.newWindow') },
    { label: '$(folder-opened) Open…', action: () => runCmd('workbench.action.files.openFolder') },
    { label: '$(repo-clone) Clone Repository…', action: () => runCmd('git.clone') },
    { label: 'Open Projects', kind: SEP }
  ];
  for (const f of vscode.workspace.workspaceFolders || []) {
    items.push({ label: `$(root-folder) ${f.name}`, description: tilde(f.uri.fsPath), detail: undefined, current: true });
  }
  items.push({ label: 'Recent Projects', kind: SEP });
  for (const w of recent.workspaces || []) {
    const uri = toUri(w.folderUri || (w.workspace && w.workspace.configPath));
    if (!uri || openPaths.has(uri.toString())) continue;
    const name = w.label || path.basename(uri.path).replace(/\.code-workspace$/, '');
    items.push({
      label: `$(folder) ${initials(name)}  ${name}`,
      description: uri.scheme === 'file' ? tilde(uri.fsPath) : uri.toString(),
      uri,
      isWorkspace: !w.folderUri,
      buttons: [{ iconPath: new vscode.ThemeIcon('window'), tooltip: t('Open in this window') }]
    });
  }

  const qp = vscode.window.createQuickPick();
  qp.items = items;
  qp.placeholder = t('Projects (Enter: new window · ▢ button: this window)');
  qp.matchOnDescription = true;
  const open = (item, sameWindow) => {
    qp.hide();
    if (item.action) return item.action();
    if (item.uri) return runCmd('vscode.openFolder', item.uri, { forceNewWindow: !sameWindow });
  };
  qp.onDidAccept(() => { const it = qp.selectedItems[0]; if (it && !it.current) open(it, false); else qp.hide(); });
  qp.onDidTriggerItemButton(e => open(e.item, true));
  qp.onDidHide(() => qp.dispose());
  qp.show();
}

// ---------------------------------------------------------------- Git

const apiOf = exp => (exp && exp.enabled ? exp.getAPI(1) : undefined);

/** API de la extensión Git si ya está activa (síncrono, para refrescos de la barra). */
function gitApi() {
  const ext = vscode.extensions.getExtension('vscode.git');
  return ext && ext.isActive ? apiOf(ext.exports) : undefined;
}

/** API de la extensión Git, activándola si hace falta. */
async function gitApiAsync() {
  const ext = vscode.extensions.getExtension('vscode.git');
  if (!ext) return undefined;
  return apiOf(ext.isActive ? ext.exports : await ext.activate());
}

function currentRepo(api) {
  if (!api || !api.repositories.length) return undefined;
  const ed = vscode.window.activeTextEditor;
  if (ed) {
    const r = api.getRepository(ed.document.uri);
    if (r) return r;
  }
  return api.repositories[0];
}

/** Ejecuta git y devuelve stdout; rechaza con el stderr de git como mensaje. */
function runGit(cwd, args) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message || '').trim()));
      else resolve(stdout);
    });
  });
}

/** Como runGit, pero ante un error devuelve '' (para datos opcionales como el reflog). */
function git(cwd, args) {
  return runGit(cwd, args).catch(() => '');
}

// Ramas locales (con upstream y ahead/behind) y remotas de un repositorio, con un solo proceso git.
// `%(upstream:track)` da "[ahead 2, behind 1]", "[gone]" o vacío.
async function listRefs(root) {
  const out = await runGit(root, ['for-each-ref', '--sort=-committerdate',
    '--format=%(refname)%00%(upstream:short)%00%(upstream:track)', 'refs/heads', 'refs/remotes']);
  const local = [], remote = [];
  for (const line of out.split('\n')) {
    if (!line) continue;
    const [ref, upstream, track] = line.split('\0');
    if (ref.startsWith('refs/heads/')) {
      const ahead = /ahead (\d+)/.exec(track), behind = /behind (\d+)/.exec(track);
      local.push({
        name: ref.slice('refs/heads/'.length),
        upstream: upstream || null,
        ahead: ahead ? +ahead[1] : 0,
        behind: behind ? +behind[1] : 0
      });
    } else if (ref.startsWith('refs/remotes/') && !ref.endsWith('/HEAD')) {
      remote.push(ref.slice('refs/remotes/'.length));
    }
  }
  return { local, remote };
}

// Ramas visitadas recientemente según el reflog (como "Recent" de IntelliJ).
async function recentBranches(root, localNames, limit = 5) {
  const out = await git(root, ['reflog', 'show', '--format=%gs', '-n', '500']);
  const seen = [];
  for (const line of out.split('\n')) {
    const m = line.match(/^checkout: moving from .+ to (.+)$/);
    if (!m) continue;
    const b = m[1].trim();
    if (localNames.has(b) && !seen.includes(b)) seen.push(b);
    if (seen.length >= limit) break;
  }
  return seen;
}

const MAIN_NAMES = new Set(['main', 'master']);

function branchIcon(name, isCurrent) {
  if (isCurrent) return '$(tag)';
  if (MAIN_NAMES.has(name.replace(/^[^/]+\//, ''))) return '$(star-full)';
  return '$(git-branch)';
}

async function pickBranch() {
  const api = await gitApiAsync();
  const repo = currentRepo(api);
  if (!repo) return vscode.window.showWarningMessage(t('No Git repository is open.'));
  const root = repo.rootUri.fsPath;
  const head = repo.state.HEAD && repo.state.HEAD.name;

  // Un solo for-each-ref (en vez de un getBranch por rama, que lanza varios procesos git cada uno).
  let refs;
  try { refs = await listRefs(root); }
  catch (e) { return vscode.window.showErrorMessage(e.message || String(e)); }
  const locals = refs.local;
  const remotes = refs.remote.map(name => ({ name }));
  const localNames = new Set(locals.map(r => r.name));
  const details = new Map(locals.map(r => [r.name, r]));

  const localItem = (name) => {
    const d = details.get(name) || {};
    const up = d.upstream || '';
    const sync = [d.behind ? `↓${d.behind}` : '', d.ahead ? `↑${d.ahead}` : ''].filter(Boolean).join(' ');
    return {
      label: `${branchIcon(name, name === head)} ${name}`,
      description: [sync, up].filter(Boolean).join('   '),
      ref: name, remote: false
    };
  };

  const recent = await recentBranches(root, localNames);
  if (head && localNames.has(head) && !recent.includes(head)) recent.unshift(head);

  const sortLocals = (a, b) => (MAIN_NAMES.has(b.name) - MAIN_NAMES.has(a.name)) || a.name.localeCompare(b.name);

  const items = [
    { label: '$(arrow-down) Update Project…', description: '⌘T', action: () => runCmd('git.pull') },
    { label: '$(check) Commit…', description: '⌘K', action: () => runCmd('workbench.view.scm') },
    { label: '$(arrow-up) Push…', description: '⇧⌘K', action: () => runCmd('git.push') },
    { label: '', kind: SEP },
    { label: '$(add) New Branch…', action: () => newBranch(repo, undefined) },
    { label: '$(list-tree) New Worktree…', action: () => runCmd('git.createWorktree') },
    { label: '$(tag) Checkout Tag or Revision…', action: () => runCmd('git.checkoutDetached') },
    { label: 'Recent', kind: SEP },
    ...recent.map(localItem),
    { label: 'Local', kind: SEP },
    ...locals.slice().sort(sortLocals).map(r => localItem(r.name)),
    { label: 'Remote', kind: SEP },
    ...remotes.slice().sort((a, b) => (MAIN_NAMES.has(b.name.split('/').slice(1).join('/')) - MAIN_NAMES.has(a.name.split('/').slice(1).join('/'))) || a.name.localeCompare(b.name))
      .map(r => ({ label: `${branchIcon(r.name, false)} ${r.name}`, ref: r.name, remote: true }))
  ];

  const qp = vscode.window.createQuickPick();
  qp.items = items;
  qp.placeholder = 'Search for branches and actions';
  qp.matchOnDescription = true;
  qp.buttons = [{ iconPath: new vscode.ThemeIcon('refresh'), tooltip: 'Fetch' }];
  qp.onDidTriggerButton(async () => { qp.busy = true; await runCmd('git.fetch'); qp.hide(); pickBranch(); });
  qp.onDidAccept(() => {
    const it = qp.selectedItems[0];
    qp.hide();
    if (!it) return;
    if (it.action) return it.action();
    if (it.ref) return branchActions(repo, it.ref, it.remote, head, localNames);
  });
  qp.onDidHide(() => qp.dispose());
  qp.show();
}

async function newBranch(repo, from) {
  const name = await vscode.window.showInputBox({
    prompt: from ? t("New branch from '{0}'", from) : t('New branch from the current one'),
    placeHolder: 'feature/mi-rama',
    validateInput: v => /^[^\s~^:?*[\\]+$/.test(v || '') ? undefined : t('Invalid branch name')
  });
  if (!name) return;
  try { await repo.createBranch(name, true, from); }
  catch (e) { vscode.window.showErrorMessage(e.message || String(e)); }
}

async function branchActions(repo, ref, isRemote, head, localNames) {
  const localName = isRemote ? ref.split('/').slice(1).join('/') : ref;
  const isCurrent = !isRemote && ref === head;
  const actions = [];
  if (!isCurrent) actions.push({ label: '$(check) Checkout', run: () => checkout(repo, ref, isRemote, localName, localNames) });
  actions.push({ label: `$(add) New Branch from '${ref}'…`, run: () => newBranch(repo, ref) });
  if (!isCurrent && head) {
    actions.push({ label: `$(git-merge) Merge '${ref}' into '${head}'`, run: () => repo.merge(ref) });
    actions.push({ label: `$(git-compare) Compare with '${head}'`, run: () => runCmd('git.viewChanges') });
  }
  if (isCurrent) {
    actions.push({ label: '$(arrow-down) Update', run: () => repo.pull() });
    actions.push({ label: '$(arrow-up) Push…', run: () => repo.push() });
    actions.push({ label: '$(edit) Rename…', run: () => runCmd('git.renameBranch') });
  }
  if (!isRemote && !isCurrent) {
    actions.push({ label: '', kind: SEP });
    actions.push({
      label: '$(trash) Delete', run: async () => {
        const ok = await vscode.window.showWarningMessage(t("Delete the local branch '{0}'?", ref), { modal: true }, t('Delete'));
        if (ok) await repo.deleteBranch(ref, false);
      }
    });
  }
  const pick = await vscode.window.showQuickPick(actions, { placeHolder: ref });
  if (!pick || !pick.run) return;
  try { await pick.run(); }
  catch (e) { vscode.window.showErrorMessage(e.message || String(e)); }
}

async function checkout(repo, ref, isRemote, localName, localNames) {
  if (!isRemote) return repo.checkout(ref);
  if (localNames.has(localName)) return repo.checkout(localName);
  await repo.createBranch(localName, true, ref);
  try { await repo.setBranchUpstream(localName, ref); } catch { /* opcional */ }
}

// ---------------------------------------------------------------- Barra de estado

// Cada asignación a un StatusBarItem (text, tooltip, show/hide) es un mensaje al proceso de la ventana,
// que vuelve a pintar el botón (y despierta el observer de titlebar-inject.js) aunque el valor sea igual.
// updateItem solo toca lo que cambió.
const itemState = new WeakMap();
function updateItem(item, { text, tooltip, visible = true }) {
  let s = itemState.get(item);
  if (!s) { s = {}; itemState.set(item, s); }
  if (text !== undefined && s.text !== text) { item.text = s.text = text; }
  if (tooltip !== undefined && s.tooltip !== tooltip) { item.tooltip = s.tooltip = tooltip; }
  if (s.visible !== visible) { s.visible = visible; visible ? item.show() : item.hide(); }
}

function registerStatus(ctx) {
  const project = vscode.window.createStatusBarItem('ijt.project', vscode.StatusBarAlignment.Left, 10002);
  project.name = t('IntelliJ Toolbar: Project');
  project.command = 'ijt.projects';
  project.tooltip = t('Recent Projects');

  const branch = vscode.window.createStatusBarItem('ijt.branchMenu', vscode.StatusBarAlignment.Left, 10001);
  branch.name = t('IntelliJ Toolbar: Branch');
  branch.command = 'ijt.branch';
  branch.tooltip = t('Git Branches and Actions');

  const refreshProject = () => {
    const name = vscode.workspace.name || (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0] && vscode.workspace.workspaceFolders[0].name);
    if (!name) { updateItem(project, { visible: false }); return; }
    updateItem(project, { text: `$(folder) ${name.replace(/ \(Workspace\)$/, '')} $(chevron-down)` });
  };

  // Un listener por repositorio, identificado por su RUTA: la API de vscode.git devuelve un objeto envoltorio
  // nuevo en cada getRepository()/repositories, así que el objeto no sirve de clave. (Antes se usaba el objeto:
  // cada `git status` añadía otro listener, que añadía otro… se duplicaban hasta dejar sin memoria al host de
  // extensiones: los cierres con código 5.) Se suelta al cerrarse el repositorio.
  const watched = new Map(); // ruta raíz → Disposable
  let branchTimer;
  // Git avisa de cambios a ráfagas (varios `git status` seguidos): una sola actualización por ráfaga.
  const scheduleBranch = () => { clearTimeout(branchTimer); branchTimer = setTimeout(refreshBranch, 50); };
  const refreshBranch = () => {
    const repo = currentRepo(gitApi());
    if (!repo) { updateItem(branch, { visible: false }); return; }
    const key = repo.rootUri.fsPath;
    if (!watched.has(key)) watched.set(key, repo.state.onDidChange(scheduleBranch));
    const h = repo.state.HEAD;
    const name = h ? (h.name || (h.commit ? h.commit.slice(0, 8) : '…')) : '…';
    updateItem(branch, { text: `$(git-branch) ${name} $(chevron-down)` });
  };

  refreshProject();
  ctx.subscriptions.push(project, branch,
    vscode.workspace.onDidChangeWorkspaceFolders(refreshProject),
    vscode.window.onDidChangeActiveTextEditor(scheduleBranch),
    { dispose: () => { clearTimeout(branchTimer); watched.forEach(d => d.dispose()); watched.clear(); } });

  gitApiAsync().then(api => {
    if (!api) return;
    const onClose = repo => {
      const key = repo && repo.rootUri && repo.rootUri.fsPath;
      const d = watched.get(key);
      if (d) { d.dispose(); watched.delete(key); }
      scheduleBranch();
    };
    ctx.subscriptions.push(api.onDidOpenRepository(scheduleBranch), api.onDidCloseRepository(onClose));
    refreshBranch();
  }).catch(() => {});
  return { project, branch };
}

module.exports = { pickProject, pickBranch, registerStatus, gitApiAsync, currentRepo, recentBranches, git, runGit, listRefs, updateItem, newBranch, MAIN_NAMES };

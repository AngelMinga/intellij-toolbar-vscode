// Puente local entre la extensión y titlebar-inject.js (menú de ramas estilo IntelliJ).
// Servidor HTTP solo en 127.0.0.1, puerto aleatorio y token secreto. El puerto y el token
// se pasan al script inyectado en el aria-label del botón de rama.
const vscode = require('vscode');
// Textos en inglés; la traducción al español está en l10n/bundle.l10n.es.json.
const t = (...args) => vscode.l10n.t(...args);
const http = require('http');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');

// Trazas de diagnóstico de titlebar-inject.js (se recorta al pasar de 256 KB).
const LOG_FILE = path.join(os.tmpdir(), 'intellij-toolbar-debug.log');
function appendLog(entry) {
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 256 * 1024) fs.writeFileSync(LOG_FILE, '');
    fs.appendFileSync(LOG_FILE, JSON.stringify(Object.assign({ at: new Date().toISOString() }, entry)) + '\n');
  } catch { /* ignore */ }
}
const menus = require('./menus');
const { runGit } = menus;

async function repoOrThrow() {
  const repo = menus.currentRepo(await menus.gitApiAsync());
  if (!repo) throw new Error(t('No Git repository is open.'));
  return repo;
}

// ---- Varios repositorios (como IntelliJ "Execute branch operations on all roots")

/** Repositorios sobre los que actúan las operaciones de rama: todos si la sincronización está activa. */
async function targetRepos() {
  const api = await menus.gitApiAsync();
  const current = menus.currentRepo(api);
  if (!current) throw new Error(t('No Git repository is open.'));
  const sync = vscode.workspace.getConfiguration('intellijToolbar').get('syncBranchOperations', true);
  if (!sync || api.repositories.length < 2) return [current];
  // El actual primero, para que sus errores se vean antes. Por ruta: vscode.git devuelve objetos nuevos en cada
  // llamada, y comparar objetos dejaba el actual dos veces (la operación se hacía dos veces en él).
  const root = current.rootUri.fsPath;
  return [current, ...api.repositories.filter(r => r.rootUri.fsPath !== root)];
}

const repoName = repo => path.basename(repo.rootUri.fsPath);

async function hasRef(repo, ref, remote) {
  const refs = await repo.getRefs({ pattern: remote ? `refs/remotes/${ref}` : `refs/heads/${ref}` });
  return refs.some(r => r.name === ref);
}

// Repositorios que se procesan a la vez: cada uno es independiente, pero sin límite podrían salir
// varias peticiones de credenciales juntas y saturar la red o el disco.
const REPO_CONCURRENCY = 4;

/**
 * Ejecuta `fn` en cada repositorio (opcionalmente solo en los que tienen `needRef`) y muestra un resumen:
 * en cuántos se hizo, cuáles no tienen la rama y cuáles fallaron. Hasta REPO_CONCURRENCY en paralelo;
 * los resúmenes conservan el orden de `repos` (el actual primero).
 */
async function forEachRepo(title, repos, fn, needRef) {
  const results = new Array(repos.length); // 'done' | 'skipped' | mensaje de error
  await withProgress(title, async progress => {
    const running = new Set();
    const report = () => progress.report({ message: [...running].join(', ') });
    let next = 0;
    const worker = async () => {
      while (next < repos.length) {
        const i = next++;
        const repo = repos[i];
        const name = repoName(repo);
        running.add(name); report();
        try {
          if (needRef && !(await needRef(repo))) { results[i] = 'skipped'; continue; }
          try { await fn(repo); results[i] = 'done'; }
          catch (e) { results[i] = { error: `${name}: ${(e && (e.stderr || e.message)) || e}`.split('\n')[0] }; }
          await refresh(repo);
        } catch (e) {
          results[i] = { error: `${name}: ${(e && e.message) || e}`.split('\n')[0] }; // falló needRef
        } finally {
          running.delete(name); report();
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(REPO_CONCURRENCY, repos.length) }, worker));
  });
  const done = [], skipped = [], failed = [];
  results.forEach((r, i) => {
    const name = repoName(repos[i]);
    if (r === 'done') done.push(name);
    else if (r === 'skipped') skipped.push(name);
    else failed.push(r.error);
  });
  if (repos.length < 2) {
    if (failed.length) throw new Error(failed[0].replace(/^[^:]+: /, ''));
    return { done, skipped, failed };
  }
  const parts = [t('{0}: {1} of {2} repositories.', title.replace(/…$/, ''), done.length, repos.length)];
  if (skipped.length) parts.push(t('Without the branch: {0}.', skipped.join(', ')));
  if (failed.length) parts.push(t('Failed: {0}', failed.join(' · ')));
  (failed.length ? vscode.window.showWarningMessage : vscode.window.showInformationMessage)(parts.join(' '));
  return { done, skipped, failed };
}

function splitRemote(ref) {
  const i = ref.indexOf('/');
  return { remote: ref.slice(0, i), branch: ref.slice(i + 1) };
}

function withProgress(title, fn) {
  return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title }, fn);
}

async function showText(content, language) {
  const doc = await vscode.workspace.openTextDocument({ content, language });
  await vscode.window.showTextDocument(doc, { preview: true });
}

async function refresh(repo) {
  try { await repo.status(); } catch { /* ignore */ }
}

// ------------------------------------------------------------------ datos

async function getBranches() {
  const repos = await targetRepos();
  const repo = repos[0]; // el actual
  const root = repo.rootUri.fsPath;
  const head = repo.state.HEAD ? (repo.state.HEAD.name || null) : null;
  // Un for-each-ref por repositorio, en paralelo. Si falla otro que no sea el actual, se ignora.
  const perRepo = await Promise.all(repos.map((r, i) =>
    menus.listRefs(r.rootUri.fsPath).catch(e => { if (i === 0) throw e; return { local: [], remote: [] }; })));
  // Ramas de todos los repositorios (sin duplicados); los datos de seguimiento salen del primero que la tenga.
  const seen = new Map(), remoteSet = new Set();
  for (const { local, remote } of perRepo) {
    for (const b of local) if (!seen.has(b.name)) seen.set(b.name, b);
    for (const n of remote) remoteSet.add(n);
  }
  const local = [...seen.values()];
  const remotes = [...remoteSet];
  const localNames = new Set(seen.keys());

  const recent = await menus.recentBranches(root, localNames, 5);
  if (head && localNames.has(head) && !recent.includes(head)) recent.unshift(head);

  return { head, root: path.basename(root), recent, local, remote: remotes, repos: repos.length };
}

// ------------------------------------------------------------------ acciones

async function checkoutRef(repo, ref, remote) {
  if (!remote) return repo.checkout(ref);
  const { branch } = splitRemote(ref);
  const refs = await repo.getRefs({ pattern: `refs/heads/${branch}` });
  if (refs.some(r => r.name === branch)) return repo.checkout(branch);
  await repo.createBranch(branch, true, ref);
  try { await repo.setBranchUpstream(branch, ref); } catch { /* opcional */ }
}

const OPS = {
  update: async () => {
    const repos = await targetRepos();
    if (repos.length < 2) return vscode.commands.executeCommand('git.pull');
    await forEachRepo('Update Project…', repos, r => r.pull());
  },
  commit: () => vscode.commands.executeCommand('workbench.view.scm'),
  push: () => vscode.commands.executeCommand('git.push'),
  fetch: async () => {
    const repos = await targetRepos();
    if (repos.length < 2) return withProgress('git fetch…', () => repos[0].fetch());
    await forEachRepo('git fetch…', repos, r => r.fetch());
  },
  newWorktree: () => vscode.commands.executeCommand('git.createWorktree'),
  checkoutTag: () => vscode.commands.executeCommand('git.checkoutDetached'),
  rename: () => vscode.commands.executeCommand('git.renameBranch'),
  // Columna de ventanas de herramientas: click sobre la ventana ya abierta la cierra (como IntelliJ).
  closePanel: () => vscode.commands.executeCommand('workbench.action.closePanel'),
  closeAuxiliaryBar: () => vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar'),
  // Clic derecho → "Remove from Sidebar" sobre una ventana fijada desde el ⋮ (pins.js).
  unpinToolWindow: ({ key }) => require('./pins').unpin(String(key || '')),

  newBranch: async ({ ref, remote }) => {
    const repos = await targetRepos();
    if (repos.length < 2) return menus.newBranch(repos[0], ref || undefined);
    const name = await vscode.window.showInputBox({
      prompt: ref ? t("New branch from '{0}' in every repository", ref) : t('New branch from the current one, in every repository'),
      placeHolder: 'feature/mi-rama',
      validateInput: v => /^[^\s~^:?*[\\]+$/.test(v || '') ? undefined : t('Invalid branch name')
    });
    if (!name) return;
    // El menú indica si `ref` es remota; no se adivina por el "/" (las locales también lo llevan).
    await forEachRepo(t('New branch {0}…', name), repos, r => r.createBranch(name, true, ref || undefined),
      ref ? r => hasRef(r, ref, !!remote) : undefined);
  },

  checkout: async ({ ref, remote }) => {
    const repos = await targetRepos();
    const local = remote ? splitRemote(ref).branch : ref;
    await forEachRepo(`Checkout ${local}…`, repos, r => checkoutRef(r, ref, remote),
      async r => (await hasRef(r, ref, remote)) || (remote && (await hasRef(r, local, false))));
  },

  checkoutRebase: async ({ ref, remote }) => {
    const repos = await targetRepos();
    await forEachRepo(t('Checkout {0} and rebase…', ref), repos, async r => {
      const head = r.state.HEAD && r.state.HEAD.name;
      if (!head) throw new Error(t('There is no current branch.'));
      await checkoutRef(r, ref, remote);
      await runGit(r.rootUri.fsPath, ['rebase', head]);
    }, r => hasRef(r, ref, remote));
  },

  compare: async ({ ref }) => {
    const repo = await repoOrThrow();
    const root = repo.rootUri.fsPath;
    const head = repo.state.HEAD && repo.state.HEAD.name || 'HEAD';
    const [inRef, inHead] = await Promise.all([
      runGit(root, ['log', '--oneline', '--decorate', `${head}..${ref}`]),
      runGit(root, ['log', '--oneline', '--decorate', `${ref}..${head}`])
    ]);
    await showText(
      `# ${t("Commits in '{0}' that are not in '{1}'", ref, head)}\n\n${inRef || t('(none)') + '\n'}\n` +
      `# ${t("Commits in '{0}' that are not in '{1}'", head, ref)}\n\n${inHead || t('(none)') + '\n'}`, 'git-rebase');
  },

  diffWorking: async ({ ref }) => {
    const repo = await repoOrThrow();
    const out = await runGit(repo.rootUri.fsPath, ['diff', ref, '--']); // "--": ref, no ruta
    await showText(out || t("No differences between '{0}' and the working tree.", ref) + '\n', 'diff');
  },

  rebaseOnto: async ({ ref, remote }) => {
    await forEachRepo(t('Rebase onto {0}…', ref), await targetRepos(), r => runGit(r.rootUri.fsPath, ['rebase', ref]),
      r => hasRef(r, ref, remote));
  },

  merge: async ({ ref, remote }) => {
    await forEachRepo(`Merge ${ref}…`, await targetRepos(), r => r.merge(ref), r => hasRef(r, ref, remote));
  },

  worktreeFrom: async ({ ref, remote }) => {
    const repo = await repoOrThrow();
    const root = repo.rootUri.fsPath;
    const local = remote ? splitRemote(ref).branch : ref;
    const def = path.join(path.dirname(root), `${path.basename(root)}-${local.replace(/[\\/]/g, '-')}`);
    const dir = await vscode.window.showInputBox({ prompt: t("Folder for the new worktree from '{0}'", ref), value: def });
    if (!dir) return;
    const args = remote ? ['worktree', 'add', '--track', '-b', local, dir, ref] : ['worktree', 'add', dir, ref];
    await withProgress(t('Creating worktree…'), () => runGit(root, args));
    const open = await vscode.window.showInformationMessage(t('Worktree created at {0}', dir), t('Open in New Window'));
    if (open) await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(dir), { forceNewWindow: true });
  },

  pullRebase: async ({ ref }) => {
    const { remote, branch } = splitRemote(ref);
    await forEachRepo(`Pull ${ref} (rebase)…`, await targetRepos(),
      r => runGit(r.rootUri.fsPath, ['pull', '--rebase', remote, branch]), r => hasRef(r, ref, true));
  },

  pullMerge: async ({ ref }) => {
    const { remote, branch } = splitRemote(ref);
    await forEachRepo(`Pull ${ref} (merge)…`, await targetRepos(),
      r => runGit(r.rootUri.fsPath, ['pull', '--no-rebase', remote, branch]), r => hasRef(r, ref, true));
  },

  delete: async ({ ref, remote }) => {
    const repo = await repoOrThrow();
    if (remote) {
      const ok = await vscode.window.showWarningMessage(
        t("Delete the REMOTE branch '{0}'? This affects the whole team.", ref), { modal: true }, t('Delete on Remote'));
      if (!ok) return;
      const { remote: r, branch } = splitRemote(ref);
      await withProgress(t('Deleting {0}…', ref), () => runGit(repo.rootUri.fsPath, ['push', r, '--delete', branch]));
      await refresh(repo);
      return;
    }
    const repos = await targetRepos();
    const question = repos.length > 1
      ? t("Delete the local branch '{0}' in every repository that has it?", ref)
      : t("Delete the local branch '{0}'?", ref);
    const ok = await vscode.window.showWarningMessage(question, { modal: true }, t('Delete'));
    if (!ok) return;
    const unmerged = [];
    await forEachRepo(t('Deleting {0}…', ref), repos, async r => {
      try { await r.deleteBranch(ref, false); }
      catch (e) {
        // Solo "no fusionada" admite forzar; cualquier otro error (p. ej. abierta en un worktree) se informa tal cual.
        const msg = String((e && (e.stderr || e.message)) || e);
        if (!(e && e.gitErrorCode === 'BranchNotFullyMerged') && !/not fully merged/i.test(msg)) throw e;
        unmerged.push(r);
        throw new Error(t('not fully merged'));
      }
    }, r => hasRef(r, ref, false));
    if (!unmerged.length) return;
    const force = await vscode.window.showWarningMessage(
      t("'{0}' is not fully merged in: {1}. Delete it anyway? Its unmerged commits will be lost.", ref, unmerged.map(repoName).join(', ')),
      { modal: true }, t('Force Delete'));
    if (force) await forEachRepo(t('Deleting {0} (forced)…', ref), unmerged, r => r.deleteBranch(ref, true));
  }
};

// ------------------------------------------------------------------ servidor

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 65536) { reject(new Error('body demasiado grande')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

// ---- Quién puede llamar al puente. Solo la ventana de VS Code: la carga desde vscode-file://vscode-app, un
// esquema registrado como estándar y seguro, así que su fetch lleva ese Origin. Una página web abierta en el
// navegador lleva el suyo (y no puede quitarlo), así que no pasa aunque adivine el puerto.
const ALLOWED_ORIGINS = new Set(['vscode-file://vscode-app']);

function sameToken(given, token) {
  if (typeof given !== 'string' || given.length !== token.length) return false;
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(token));
}

/**
 * Comprueba una petición. Origen: el de VS Code (o ninguno: no viene de una página web). Host: 127.0.0.1 con
 * nuestro puerto (contra DNS rebinding: un dominio que resuelve a 127.0.0.1 llega con su propio Host).
 * Token: el de la sesión (salvo en el preflight OPTIONS, que el navegador manda sin cabeceras propias).
 * Devuelve { status } si hay que rechazarla, o { origin } si pasa.
 */
function authorize(req, token, port) {
  const origin = req.headers.origin;
  if (origin !== undefined && !ALLOWED_ORIGINS.has(origin)) return { status: 403, reason: `origen no permitido: ${origin}` };
  if (req.headers.host !== `127.0.0.1:${port}`) return { status: 403, reason: `host no permitido: ${req.headers.host}` };
  if (req.method !== 'OPTIONS' && !sameToken(req.headers['x-ijt-token'], token)) return { status: 403, reason: 'token' };
  return { origin };
}

function start(ctx, branchItem) {
  const token = crypto.randomBytes(24).toString('hex');
  let port;
  const server = http.createServer(async (req, res) => {
    const auth = authorize(req, token, port);
    if (auth.status) {
      // Visible en Output → Extension Host: si VS Code cambiara su origen, aquí se vería por qué falla.
      if (auth.reason !== 'token') console.warn(`[intellij-toolbar] puente: petición rechazada (${auth.reason})`);
      res.writeHead(auth.status);
      return res.end();
    }
    if (auth.origin) {
      res.setHeader('Access-Control-Allow-Origin', auth.origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'content-type, x-ijt-token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    try {
      if (req.method === 'GET' && req.url === '/branches') return send(200, await getBranches());
      if (req.method === 'POST' && req.url === '/log') {
        appendLog(await readBody(req));
        return send(200, { ok: true });
      }
      if (req.method === 'POST' && req.url === '/action') {
        const body = await readBody(req);
        // Solo las acciones propias de OPS (no "constructor", "toString"… heredadas de Object).
        const op = typeof body.op === 'string' && Object.prototype.hasOwnProperty.call(OPS, body.op) ? OPS[body.op] : null;
        if (!op) return send(400, { error: t('Unknown action: {0}', String(body.op)) });
        if (body.wait) {
          try { await op(body); return send(200, { ok: true }); }
          catch (e) { return send(500, { error: e && e.message ? e.message : String(e) }); }
        }
        send(202, { ok: true }); // responder ya: la acción puede abrir diálogos
        try { await op(body); }
        catch (e) { vscode.window.showErrorMessage(e && e.message ? e.message : String(e)); }
        return;
      }
      send(404, { error: 'not found' });
    } catch (e) {
      send(500, { error: e && e.message ? e.message : String(e) });
    }
  });

  server.on('error', e => console.error('[intellij-toolbar] bridge', e));
  // Con MultiGit instalado, el botón de rama abre su popup (los repos que detecta MultiGit, Smart Checkout,
  // Align…): sin "[ijt:puerto:token]" la barra inyectada no abre el popup propio y VS Code ejecuta el comando.
  const applyMode = () => {
    if (useMultiGit()) {
      branchItem.command = MULTIGIT_POPUP;
      branchItem.tooltip = t('Git Branches and Actions (MultiGit)');
      branchItem.accessibilityInformation = { label: t('Git Branches and Actions (MultiGit)'), role: 'button' };
      return;
    }
    branchItem.command = 'ijt.branch';
    branchItem.tooltip = t('Git Branches and Actions');
    if (port) branchItem.accessibilityInformation = { label: `${t('Git Branches and Actions')} [ijt:${port}:${token}]`, role: 'button' };
  };
  const pins = require('./pins');
  server.listen(0, '127.0.0.1', () => {
    ({ port } = server.address());
    applyMode();
    pins.setBridgeTag(`[ijt:${port}:${token}]`);
  });
  applyMode();
  ctx.subscriptions.push(
    { dispose: () => { server.close(); pins.setBridgeTag(''); } },
    vscode.extensions.onDidChange(applyMode),
    vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('intellijToolbar.useMultiGitBranchPopup')) applyMode(); }),
  );
}

// ---- MultiGit

const MULTIGIT_IDS = ['angelminga-multigit.multigit', 'angelminga.multigit'];
const MULTIGIT_POPUP = 'multigit.branches';

/** ¿Usar el popup de ramas de MultiGit? Si está instalado y el ajuste no lo desactiva. */
function useMultiGit() {
  if (!vscode.workspace.getConfiguration('intellijToolbar').get('useMultiGitBranchPopup', true)) return false;
  return MULTIGIT_IDS.some(id => vscode.extensions.getExtension(id));
}

module.exports = { start, authorize, targetRepos };

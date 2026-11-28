// menus.js / bridge.js con la API real de vscode.git: getRepository() y repositories devuelven un objeto
// envoltorio NUEVO en cada llamada (new ApiRepository(repo)). Nada puede usarse como clave por identidad.
// Antes: cada actualización de estado añadía otro listener (que a su vez añadía otro…): los listeners se
// duplicaban con cada `git status` hasta dejar sin memoria al host de extensiones (crash con código 5).
const test = require('node:test');
const assert = require('node:assert/strict');
const { installVscode, makeContext, wait } = require('./helpers/vscode-mock');

const mock = installVscode();

// Repositorio interno de vscode.git: un emisor de "cambió el estado". Como el Emitter de VS Code, admite la
// misma función registrada varias veces (y la llama una vez por registro): por eso una lista, no un Set.
function internalRepo(root, branch) {
  const listeners = [];
  return {
    root, head: { name: branch, commit: 'abc12345' }, listeners,
    fire() { listeners.slice().forEach(l => l()); }
  };
}
// Envoltorio público, nuevo en cada llamada, como ApiRepository.
const wrap = r => ({
  rootUri: { fsPath: r.root },
  state: {
    get HEAD() { return r.head; },
    onDidChange: l => {
      const entry = () => l();
      r.listeners.push(entry);
      return { dispose: () => { const i = r.listeners.indexOf(entry); if (i >= 0) r.listeners.splice(i, 1); } };
    }
  }
});

const repos = [internalRepo('/w/app', 'main'), internalRepo('/w/lib', 'develop')];
const api = {
  get repositories() { return repos.map(wrap); },
  getRepository: () => wrap(repos[0]),
  onDidOpenRepository: () => ({ dispose() {} }),
  onDidCloseRepository: () => ({ dispose() {} })
};
mock.state.extensions.push({ id: 'vscode.git', isActive: true, exports: { enabled: true, getAPI: () => api }, activate: async () => ({ enabled: true, getAPI: () => api }) });

const menus = require('../menus');
const branchItem = menus.registerStatus(makeContext()).branch;

test('un solo listener por repositorio aunque Git actualice su estado muchas veces', async () => {
  await wait(30);
  for (let i = 0; i < 12; i++) { repos[0].fire(); await wait(5); }
  await wait(120);
  assert.equal(repos[0].listeners.length, 1, `listeners en el repositorio: ${repos[0].listeners.length}`);
});

test('la rama de la barra se actualiza al cambiar de rama', async () => {
  repos[0].head = { name: 'feature/login', commit: 'def67890' };
  repos[0].fire();
  await wait(120);
  assert.match(branchItem.text, /feature\/login/);
});

test('cambiar de editor muchas veces no añade listeners', async () => {
  for (let i = 0; i < 20; i++) mock.fire('activeEditor', mock.editor);
  await wait(120);
  assert.equal(repos[0].listeners.length, 1);
});

test('operaciones de rama en varios repos: el actual no se repite', async () => {
  const bridge = require('../bridge');
  const roots = (await bridge.targetRepos()).map(r => r.rootUri.fsPath);
  assert.deepEqual(roots, ['/w/app', '/w/lib']);
});

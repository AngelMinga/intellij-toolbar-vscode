// API de VS Code simulada para probar la extensión con Node, sin VS Code.
// Cada escritura en un StatusBarItem (text, tooltip, show…) es en VS Code un mensaje que repinta el botón:
// se registran en `writes` para poder contar repintados.
const Module = require('module');

function createVscode() {
  const writes = [];
  const listeners = {};
  const commandsRun = [];
  const event = name => listener => {
    (listeners[name] = listeners[name] || []).push(listener);
    return { dispose() { listeners[name] = listeners[name].filter(l => l !== listener); } };
  };
  const fire = (name, arg) => (listeners[name] || []).forEach(l => l(arg));

  class Position { constructor(line, character) { this.line = line; this.character = character; } }
  class Range {
    constructor(a, b, c, d) { this.start = new Position(a, b); this.end = new Position(c, d); }
    contains(p) { return p.line >= this.start.line && p.line <= this.end.line; }
  }

  const editor = {
    document: { uri: { scheme: 'file', fsPath: '/w/lib/a.dart', toString: () => 'file:///w/lib/a.dart' }, version: 1, getText: () => '' },
    selections: [{ active: new Position(0, 0), isEmpty: true, start: new Position(0, 0), end: new Position(0, 0) }],
    options: { insertSpaces: true, tabSize: 2 }
  };
  editor.selection = editor.selections[0];

  const state = { symbolCalls: 0, config: {}, extensions: [] };

  const vscode = {
    version: '1.148.0',
    StatusBarAlignment: { Left: 1, Right: 2 },
    QuickPickItemKind: { Separator: -1 },
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 },
    ConfigurationTarget: { Global: 1 },
    ProgressLocation: { Notification: 15 },
    ThemeIcon: class {},
    Uri: { file: p => ({ fsPath: p, scheme: 'file', toString: () => 'file://' + p }) },
    env: { appRoot: '/nonexistent', language: 'en' },
    // Como vscode.l10n.t sin diccionario (inglés): sustituye {0}, {1}…
    l10n: { t: (message, ...args) => String(message).replace(/\{(\d+)\}/g, (_, i) => String(args[i])) },
    window: {
      activeTextEditor: editor,
      createStatusBarItem(id) {
        const st = { id };
        const item = { dispose() { writes.push(id + '.dispose'); } };
        for (const k of ['text', 'tooltip', 'command', 'name', 'accessibilityInformation']) {
          Object.defineProperty(item, k, { get: () => st[k], set: v => { st[k] = v; writes.push(id + '.' + k); } });
        }
        item.show = () => writes.push(id + '.show');
        item.hide = () => writes.push(id + '.hide');
        return item;
      },
      onDidChangeActiveTextEditor: event('activeEditor'),
      onDidChangeTextEditorSelection: event('selection'),
      onDidChangeTextEditorOptions: event('options'),
      showErrorMessage: async () => undefined,
      showInformationMessage: async () => undefined,
      showWarningMessage: async () => undefined,
      withProgress: async (_o, fn) => fn({ report() {} }),
      createQuickPick: () => ({})
    },
    workspace: {
      name: 'app',
      workspaceFolders: [{ name: 'app', uri: { fsPath: '/w', toString: () => 'file:///w' } }],
      getWorkspaceFolder: () => ({ name: 'app', uri: { fsPath: '/w' } }),
      getConfiguration: section => ({
        get: (k, d) => (`${section}.${k}` in state.config ? state.config[`${section}.${k}`] : d),
        update: async (k, v) => { state.config[`${section}.${k}`] = v; }
      }),
      onDidChangeWorkspaceFolders: event('folders'),
      onDidChangeConfiguration: event('config'),
      onDidCloseTextDocument: event('close')
    },
    languages: { getDiagnostics: () => [], onDidChangeDiagnostics: event('diagnostics') },
    debug: { activeDebugSession: undefined, onDidStartDebugSession: event('debugStart'), onDidTerminateDebugSession: event('debugEnd') },
    extensions: {
      get all() { return state.extensions; },
      getExtension: id => state.extensions.find(e => e.id.toLowerCase() === id.toLowerCase()),
      onDidChange: event('extensions')
    },
    commands: {
      registerCommand: () => ({ dispose() {} }),
      getCommands: async () => [],
      executeCommand: async (cmd, ...args) => {
        commandsRun.push(cmd);
        if (cmd === 'vscode.executeDocumentSymbolProvider') {
          state.symbolCalls++;
          return [{ name: 'A', range: new Range(0, 0, 99, 0), children: [] }];
        }
        return state.onCommand ? state.onCommand(cmd, ...args) : undefined;
      }
    }
  };
  return { vscode, writes, fire, editor, Position, state, commandsRun };
}

/** Instala el mock como módulo 'vscode' (antes de requerir la extensión) y lo devuelve. */
function installVscode() {
  const mock = createVscode();
  const original = Module._load;
  Module._load = function (request, ...rest) {
    return request === 'vscode' ? mock.vscode : original.call(this, request, ...rest);
  };
  return mock;
}

/** Cuenta escrituras por "id.propiedad" y vacía el registro. */
function takeWrites(writes) {
  const counts = {};
  for (const w of writes) counts[w] = (counts[w] || 0) + 1;
  writes.length = 0;
  return counts;
}

/** Contexto de extensión mínimo. `pins`: fijadas guardadas. */
function makeContext(extra = {}) {
  const global = new Map();
  return Object.assign({
    subscriptions: { push() {} },
    globalState: { get: (k, d) => (global.has(k) ? global.get(k) : (d === undefined ? true : d)), update: async (k, v) => { global.set(k, v); } },
    workspaceState: { get() {}, update: async () => {} }
  }, extra);
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

module.exports = { installVscode, takeWrites, makeContext, wait };

# IntelliJ Toolbar for VS Code

[Español](README.es.md)

The IntelliJ IDEA interface (New UI, 2024+) in VS Code: a title bar with project, branch and Run; tool window
bars; editor, side bar and panel as "islands"; and the Islands Dark and Light themes. One command switches on
the fly between this view and the standard VS Code one.

![IntelliJ view with the Islands Dark theme](media/screenshots/hero-dark.png)

| Islands Light | Branches menu |
| --- | --- |
| ![IntelliJ view with the Islands Light theme](media/screenshots/hero-light.png) | ![Branches menu](media/screenshots/branches.png) |

## Features

- **Title bar, left:** project (recent projects, open in this window or a new one) and branch, with an
  IntelliJ-like branches menu: *Recent / Local / Remote* in collapsible folders and a submenu per branch
  (Checkout, New Branch from, Rebase, Merge, Compare, Pull, Delete…). With several repositories open, branch
  operations run in every repository that has the branch (`intellijToolbar.syncBranchOperations`).
- **Title bar, right:** Hot Reload and Hot Restart (Flutter, during a debug session), `⋮` (DevTools, Get
  Packages, Clean, Edit Configurations…), a magnifier that opens the VS Code search, and a ⚙ with Settings,
  Keymap, Plugins, Theme and Zoom.
- **Left tool window bar:** Project, Commit, Structure and Bookmarks at the top; Run, Terminal, Output,
  Problems, TODO and Git at the bottom. The open tool window is highlighted and clicking it again closes it.
  `⋯` (*More Tool Windows*) opens the rest and pins them to the bar (right-click → *Remove from Sidebar*).
- **Right tool window bar:** Notifications and, when installed, Running Devices (PhonePane), Flutter
  Inspector and AI (Claude Code).
- **Editor:** IntelliJ-style tabs and a problems indicator for the current file (top right).
- **Status bar:** `project › folder › file › Class › method` path, `13:1` position and indentation.
- **Themes:** *Islands Dark (IntelliJ)* and *Islands Light (IntelliJ)*, with IntelliJ's colors, and *Islands
  Dark (VS Code code colors)*, with the Islands interface and VS Code's default code colors.
- **English and Spanish**, following the VS Code display language.

It works best together with other extensions by the same author, all optional:
[run-configurations](https://github.com/AngelMinga/run-config) (device, configuration, Run, Debug and Stop in
the title bar) and [MultiGit](https://github.com/AngelMinga/MultiGit) (the branch button opens its popup;
disable it with `intellijToolbar.useMultiGitBranchPopup`).

## Enabling the title bar

The VS Code extension API can't add buttons to the title bar or change how the window looks. So the
extension creates its buttons in the status bar, and a script moves them into place. That script is loaded
by [Custom CSS and JS Loader](https://marketplace.visualstudio.com/items?itemName=be5invis.vscode-custom-css).

1. Install IntelliJ Toolbar.
2. After a few seconds it asks **enable the IntelliJ-style title bar?** → *Enable*. It installs the loader if
   needed and configures it. (Also: `Cmd/Ctrl+Shift+P` → **IntelliJ Toolbar: Enable the IntelliJ-Style Title Bar**.)
3. Restart VS Code (quit and reopen; *Reload Window* is not enough).

Because this modifies VS Code, it shows *"Your Code installation appears to be corrupt"*: that's the
injection, choose *Don't Show Again*. Every VS Code update removes the injection: the extension re-enables it
and asks you to restart.

Without the title bar everything still works, with the buttons in the status bar.

## Switching view or removing it

- **IntelliJ Toolbar: Switch View** (or ⚙ → *Switch to the standard VS Code view*): back to the standard
  window instantly, no restart. To return, use the *IntelliJ* button in the status bar. Each view remembers
  its theme.
- **IntelliJ Toolbar: Remove the Title Bar** (or ⚙ → *Remove the title bar*): undoes the injection. Do this
  before uninstalling. If you uninstall without it, the window looks standard again after 20 seconds and you
  can remove it later with the loader's *Disable Custom CSS and JS*.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `intellijToolbar.layout` | `intellij` | View: `intellij` or `vscode` (standard). |
| `intellijToolbar.autoEnableInjection` | `true` | Offer to enable the title bar, update it, and re-enable it after VS Code updates. |
| `intellijToolbar.syncBranchOperations` | `true` | Branch operations in every open repository. |
| `intellijToolbar.useMultiGitBranchPopup` | `true` | With MultiGit installed, the branch button opens its popup. |
| `intellijToolbar.showBranch` / `showDevice` | `true` | Branch and device buttons in the editor title bar. |
| `intellijToolbar.editorTitleButtons` | `false` | Buttons in the editor title bar too (without the injected title bar). |

## Limitations

- Designed for **macOS** (window buttons on the left). It works on Windows and Linux, with small visual
  differences, and the restart after enabling the title bar is manual.
- The title bar recognizes parts of VS Code by their **English** names (Explorer, Terminal, Hide Panel…). With
  VS Code in another language, the bar order, the renamed titles and the open tool window highlight may not
  apply.
- It depends on VS Code's internal structure: a new VS Code version can break some detail until the extension
  is updated. Tested with VS Code 1.148.
- If VS Code is installed without write access (e.g. snap on Linux), the loader can't inject the title bar.
- Islands Light/Dark are tuned for Dart and JavaScript/TypeScript; other languages use the generic colors.

## Privacy and security

No data is sent anywhere. The branches menu uses a local HTTP server bound to `127.0.0.1`, on a random port
with a secret per-session token, so the injected title bar can talk to the extension. It only accepts
requests from the VS Code window itself (origin `vscode-file://vscode-app` and host `127.0.0.1:<port>`).

## Development

```bash
npm install
npm test                 # tests (node --test + jsdom): injected title bar, bridge, guided setup, l10n…
npm run package          # builds intellij-toolbar-<version>.vsix
code --install-extension intellij-toolbar-<version>.vsix --force
```

- UI strings are in English (`vscode.l10n.t`); the Spanish translation is in `l10n/bundle.l10n.es.json` and
  `package.nls.es.json`. A test fails if a string is missing from the translation.
- `themes/build_islands_light.py` regenerates Islands Light from IntelliJ IDEA's own theme files.
- `scripts/screenshot-demo.sh` creates the demo project used for the screenshots.
- `setup/` holds the author's personal VS Code setup: [setup/SETUP.md](setup/SETUP.md).

## License

MIT

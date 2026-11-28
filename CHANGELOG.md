# Changelog

## 0.17.0

First version prepared for publishing.

- **Fix: extension host crashes (out of memory)**. The branch button subscribed to Git state changes using the
  repository object as the key, but the `vscode.git` API returns a new object on every call: each `git status`
  added another listener, which added another one… The listeners doubled on every Git update until the
  extension host ran out of memory (exit code 5) and VS Code restarted it. Present since the first version.
  Repositories are now identified by their path and Git updates are coalesced.
- **Fix: branch operations ran twice on the current repository** with several repositories open, for the
  same reason.
- **English and Spanish**: the interface, commands and settings are in English and follow the VS Code
  display language (Spanish translation in `l10n/` and `package.nls.es.json`). README in both languages.
- **Safer local bridge**: it only accepts requests from the VS Code window (origin `vscode-file://vscode-app`,
  previously any), with host `127.0.0.1:<port>` (against DNS rebinding), a constant-time token comparison and
  only the bridge's own actions.
- **Tests and CI**: 40 tests with `node --test` and jsdom (injected title bar, restarts, menus, bridge, guided
  setup, repaints, translations) and a GitHub Actions workflow that runs them and builds the `.vsix` on every
  push.
- **Islands Light (IntelliJ) theme**: the light version, with the colors of IntelliJ 2026.3 Islands Light
  (gray frame, white islands, blue keywords, green strings…). Generated from IntelliJ's own files with
  `themes/build_islands_light.py`, translating each color of the dark theme through its IntelliJ key.
- **Guided title bar setup**: the first time it offers to enable it (installs Custom CSS and JS Loader if
  needed and configures it). The script is packaged and copied to a fixed path, so it keeps working when the
  extension updates; if the new version changes it, it is re-injected.
- **Remove the title bar**: a command (and ⚙ → *Remove the title bar*) that restores the default VS Code
  window. If the extension is uninstalled with the title bar still injected, VS Code looks standard again
  after 20 seconds.
- **Tabs use the active theme's colors**: they work with light and dark themes, not only with Islands.
- **Light themes**: the colored icons (Run, Debug, Hot Reload, branches, ↑/↓) use darker tones; IntelliJ's
  dark-theme colors were below the minimum contrast on a light background.
- Outside macOS, the restart prompt asks to quit and reopen VS Code instead of quitting without reopening.

## 0.16.x

- Switch on the fly between the IntelliJ view and the standard VS Code one (each remembers its theme).
- Activates when VS Code starts (it used to wait for every other extension: up to 15 s without buttons).
- Clicking a button again closes its menu; clicking an open tool window again closes it, even while the
  extension host is down or restarting.
- No dead or lost buttons when VS Code rebuilds the title bar, closes an editor group or restarts the
  extension host.
- Other extensions' status bar items no longer fail to be added.
- Less work: no redundant repaints, no symbol requests on every typing pause.
- With MultiGit installed, the branch button opens its popup.

## 0.15.0 and earlier

- IntelliJ-style title bar: project, branch with its own menu (operations in every repository), device,
  configuration, Run, Debug, Hot Reload/Restart, ⋮, search and ⚙.
- Tool window bars (left and right), More Tool Windows with pinned tool windows.
- Islands, Inter font, IntelliJ-style titles, status bar with navigation path and position.
- Islands Dark (IntelliJ) and Islands Dark (VS Code code colors) themes.

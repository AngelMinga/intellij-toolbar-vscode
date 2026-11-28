# IntelliJ Toolbar para VS Code

[English](README.md)

La interfaz de IntelliJ IDEA (New UI, 2024+) en VS Code: barra de título con proyecto, rama y Run;
columnas de ventanas de herramientas; editor, barra lateral y panel como "islas"; y los temas Islands Dark y Light.
Un comando cambia en caliente entre esta vista y la normal de VS Code.

![Vista IntelliJ con el tema Islands Dark](media/screenshots/hero-dark.png)

| Islands Light | Menú de ramas |
| --- | --- |
| ![Vista IntelliJ con el tema Islands Light](media/screenshots/hero-light.png) | ![Menú de ramas](media/screenshots/branches.png) |

## Qué incluye

- **Barra de título, izquierda:** proyecto (proyectos recientes, abrir en esta ventana o en otra) y rama,
  con un menú de ramas como el de IntelliJ: *Recent / Local / Remote* en carpetas plegables y un submenú por
  rama (Checkout, New Branch from, Rebase, Merge, Compare, Pull, Delete…). Con varios repositorios abiertos,
  las operaciones se aplican en todos los que tengan la rama (`intellijToolbar.syncBranchOperations`).
- **Barra de título, derecha:** Hot Reload y Hot Restart (Flutter, durante una sesión de debug), `⋮` (DevTools,
  Get Packages, Clean, Edit Configurations…), una lupa que abre el buscador de VS Code y un ⚙ con Settings,
  Keymap, Plugins, Theme y Zoom.
- **Columna izquierda:** Project, Commit, Structure y Bookmarks arriba; Run, Terminal, Output, Problems, TODO
  y Git abajo. La ventana abierta queda resaltada y volver a pulsarla la cierra. `⋯` (*More Tool Windows*)
  abre el resto y las deja fijadas en la columna (clic derecho → *Remove from Sidebar*).
- **Columna derecha:** Notifications y, si están instaladas, Running Devices (PhonePane), Flutter Inspector
  y AI (Claude Code).
- **Editor:** pestañas e indicador de problemas del archivo (arriba a la derecha) como IntelliJ.
- **Barra de estado:** ruta `proyecto › carpeta › archivo › Clase › método`, posición `13:1` e indentación.
- **Temas:** *Islands Dark (IntelliJ)* e *Islands Light (IntelliJ)*, con los colores de IntelliJ, e
  *Islands Dark (código VS Code)*, con la interfaz de Islands y los colores de código de VS Code.
- **Inglés y español**, según el idioma de VS Code.

Funciona mejor junto a otras extensiones del mismo autor, todas opcionales:
[run-configurations](https://github.com/AngelMinga/run-config) (device, configuración, Run, Debug y Stop en
la barra de título) y [MultiGit](https://github.com/AngelMinga/MultiGit) (el botón de rama abre su popup; se desactiva con
`intellijToolbar.useMultiGitBranchPopup`).

## Activar la barra de título

La API de extensiones de VS Code no permite poner botones en la barra de título ni cambiar el aspecto de la
ventana. Por eso la extensión crea sus botones en la barra de estado, y un script los mueve a su sitio. Ese
script se carga con [Custom CSS and JS Loader](https://marketplace.visualstudio.com/items?itemName=be5invis.vscode-custom-css).

1. Instala IntelliJ Toolbar.
2. A los pocos segundos pregunta **¿activar la barra de título estilo IntelliJ?** → *Activar*. Instala el
   loader si falta y lo configura. (También: `Cmd/Ctrl+Shift+P` → **IntelliJ Toolbar: Activar la barra de título estilo IntelliJ**.)
3. Reinicia VS Code (cerrar y abrir; *Reload Window* no basta).

Al ser una modificación de VS Code, este muestra *"Your Code installation appears to be corrupt"*: es por la
inyección, elige *Don't Show Again*. Cada actualización de VS Code borra la inyección: la extensión la
reactiva sola y pide reiniciar.

Sin la barra activada, todo funciona igual, pero con los botones en la barra de estado.

## Cambiar de vista o quitarla

- **IntelliJ Toolbar: Cambiar vista** (o ⚙ → *Cambiar a la vista normal de VS Code*): vuelve a la ventana normal
  al instante, sin reiniciar. Para regresar, el botón *IntelliJ* de la barra de estado. Cada vista recuerda su tema.
- **IntelliJ Toolbar: Quitar la barra de título** (o ⚙ → *Quitar la barra de título*): deshace la inyección.
  Hazlo antes de desinstalar el plugin. Si lo desinstalas sin quitarla, la ventana vuelve a verse normal a los
  20 segundos y puedes quitarla después con *Disable Custom CSS and JS* del loader.

## Ajustes

| Ajuste | Por defecto | Qué hace |
| --- | --- | --- |
| `intellijToolbar.layout` | `intellij` | Vista: `intellij` o `vscode` (normal). |
| `intellijToolbar.autoEnableInjection` | `true` | Ofrecer activar la barra, actualizarla y reactivarla tras actualizar VS Code. |
| `intellijToolbar.syncBranchOperations` | `true` | Operaciones de rama en todos los repositorios abiertos. |
| `intellijToolbar.useMultiGitBranchPopup` | `true` | Con MultiGit instalado, el botón de rama abre su popup. |
| `intellijToolbar.showBranch` / `showDevice` | `true` | Botones de rama y device en la barra del editor. |
| `intellijToolbar.editorTitleButtons` | `false` | Botones también en la barra del editor (sin la barra de título). |

## Limitaciones

- Pensado para **macOS** (botones de ventana a la izquierda). En Windows y Linux funciona, con algún detalle
  visual distinto, y el reinicio tras activar la barra es manual.
- La barra reconoce partes de VS Code por su nombre en **inglés** (Explorer, Terminal, Hide Panel…). Con VS Code
  en otro idioma, el orden de la columna, los títulos renombrados y el resaltado de la ventana abierta pueden no
  aplicarse.
- Depende de la estructura interna de VS Code: una versión nueva puede romper algún detalle hasta que se actualice
  el plugin. Probado con VS Code 1.148.
- Si VS Code está instalado sin permiso de escritura (p. ej. snap en Linux), el loader no puede inyectar la barra.

## Privacidad y seguridad

No envía datos a ningún sitio. El menú de ramas usa un servidor HTTP local solo en `127.0.0.1`, con un puerto
aleatorio y un token secreto por sesión, para que la barra inyectada hable con la extensión. Solo acepta
peticiones de la propia ventana de VS Code (origen `vscode-file://vscode-app` y host `127.0.0.1:<puerto>`).

## Desarrollo

```bash
npm install
npm test                 # tests (node --test + jsdom): barra inyectada, puente, activación guiada…
npm run package          # genera intellij-toolbar-<versión>.vsix
code --install-extension intellij-toolbar-<versión>.vsix --force
```

- Los textos están en inglés (`vscode.l10n.t`); la traducción al español está en `l10n/bundle.l10n.es.json` y
  `package.nls.es.json`. Un test falla si falta alguna traducción.
- `themes/build_islands_light.py` regenera Islands Light a partir de los temas de IntelliJ IDEA.
- `scripts/screenshot-demo.sh` crea el proyecto de demostración de las capturas.
- `setup/` contiene la configuración personal del autor (ajustes, atajos y extensiones) y un script que la instala
entera: [setup/SETUP.md](setup/SETUP.md).

## Licencia

MIT

# Capturas del README

Se hacen con el proyecto de demostración (sin código real de nadie):

```bash
scripts/screenshot-demo.sh /tmp/wallet_app      # crea el proyecto: ramas locales y remotas, un cambio sin commit
(cd /tmp/wallet_app && flutter pub get)          # para que Dart no subraye nada
code --new-window /tmp/wallet_app
```

En esa ventana: abre `lib/screens/wallet_screen.dart` (cursor dentro de `build`), deja el árbol **Project**
desplegado (`lib › screens`) y abre el panel **Terminal**. Ventana de unos 1600 × 1000.
Captura la ventana con **⇧⌘4**, luego **Espacio** y clic (con **⌥** pulsado sale sin sombra).

| Archivo | Qué mostrar |
| --- | --- |
| `hero-dark.png` | Vista IntelliJ con **Islands Dark (IntelliJ)**. |
| `hero-light.png` | La misma ventana con **Islands Light (IntelliJ)**. |
| `branches.png` | El menú de ramas abierto, con *Local* desplegado y el submenú de `develop` a un lado. Con MultiGit instalado, pon antes `"intellijToolbar.useMultiGitBranchPopup": false` para mostrar el menú propio. |

Guárdalas aquí con esos nombres. `npm run publish` comprueba que existan todas las imágenes del README.

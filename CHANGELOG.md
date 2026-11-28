# Changelog

## 0.17.0

Primera versión preparada para publicar.

- **Puente local más seguro**: solo acepta peticiones de la ventana de VS Code (origen
  `vscode-file://vscode-app`, antes cualquiera), con Host `127.0.0.1:<puerto>` (contra DNS rebinding), token
  comparado en tiempo constante y solo las acciones propias del puente.
- **Tests y CI**: 32 tests con `node --test` y jsdom (barra inyectada, reinicios, menús, puente, activación
  guiada, repintados) y GitHub Actions que los ejecuta y empaqueta el `.vsix` en cada push.
- **Tema Islands Light (IntelliJ)**: la versión clara, con los colores de Islands Light de IntelliJ 2026.3
  (marco gris, islas blancas, palabras clave azules, strings verdes…). Se genera desde los archivos de
  IntelliJ con `themes/build_islands_light.py`, traduciendo cada color del tema oscuro por su clave en IntelliJ.
- **Activación guiada de la barra de título**: la primera vez ofrece activarla (instala Custom CSS and JS
  Loader si falta y lo configura). El script va empaquetado y se copia a una ruta fija, así que sigue
  funcionando al actualizar el plugin; si la versión nueva trae cambios, se reinyecta sola.
- **Quitar la barra de título**: comando (y ⚙ → *Quitar la barra de título*) que deja VS Code como de
  fábrica. Si el plugin se desinstala con la barra aún inyectada, a los 20 s VS Code vuelve a verse normal.
- **Pestañas con los colores del tema activo**: funcionan con temas claros y oscuros, no solo con Islands.
- **Temas claros**: los íconos de colores (Run, Debug, Hot Reload, ramas, ↑/↓) usan tonos más oscuros con
  un tema claro; los de IntelliJ oscuro no llegaban al contraste mínimo sobre fondo claro.
- Fuera de macOS, el aviso de reinicio pide cerrar y abrir VS Code en vez de cerrarlo sin volver a abrirlo.

## 0.16.x

- Cambio en caliente entre la vista IntelliJ y la normal de VS Code (cada una recuerda su tema).
- Se activa al arrancar VS Code (antes esperaba a todas las demás extensiones: hasta 15 s sin botones).
- Volver a pulsar un botón cierra su menú; volver a pulsar una ventana abierta la cierra, también con el
  host de extensiones caído o reiniciándose.
- Sin botones muertos ni perdidos cuando VS Code reconstruye la barra de título, cierra un grupo de
  editores o reinicia el host de extensiones.
- Los items de otras extensiones ya no fallan al añadirse a la barra de estado.
- Menos trabajo: sin repintados redundantes, sin consultas de símbolos en cada pausa al escribir.
- Con MultiGit instalado, el botón de rama abre su popup.

## 0.15.0 y anteriores

- Barra de título estilo IntelliJ: proyecto, rama con menú propio (operaciones en todos los repositorios),
  device, configuración, Run, Debug, Hot Reload/Restart, ⋮, lupa y ⚙.
- Columnas de ventanas de herramientas (izquierda y derecha), More Tool Windows con ventanas fijadas.
- Islas, fuente Inter, títulos como IntelliJ, barra de estado con ruta de navegación y posición.
- Temas Islands Dark (IntelliJ) e Islands Dark (código VS Code).

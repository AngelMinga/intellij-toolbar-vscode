#!/usr/bin/env python3
"""Genera islands-light-intellij-color-theme.json a partir de Islands Dark (IntelliJ) y de los temas de IntelliJ.

Para no inventar colores, cada color del tema oscuro se traduce por su significado en IntelliJ:
  1. Se busca qué clave de IntelliJ da ese color en Islands Dark (p. ej. MainWindow.background, o el atributo
     DEFAULT_KEYWORD del esquema de editor).
  2. Se toma el valor de esa misma clave en Islands Light (ManyIslandsLight.theme.json y sus padres, y el esquema
     de editor "Light" más el del plugin de JavaScript).
Cuando un color oscuro corresponde a varias claves, gana la que más se parece al nombre de la clave de VS Code;
en los colores de código, los atributos genéricos DEFAULT_*. Los pocos sin equivalente están en OVERRIDES.

Uso (con IntelliJ IDEA 2026.3 instalado; lee sus archivos, no los copia):
  python3 themes/build_islands_light.py [ruta a IntelliJ IDEA.app]
"""
import collections
import copy
import json
import os
import re
import sys
import tempfile
import zipfile
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'islands-dark-intellij-color-theme.json')
OUT = os.path.join(HERE, 'islands-light-intellij-color-theme.json')
APP = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Applications/IntelliJ IDEA.app')

# Colores de código sin valor explícito en el esquema Light (IntelliJ usa el de Default, definido en código).
TOKEN_OVERRIDES = {
    '#D5B778': '#0033B3',  # etiquetas HTML/XML/JSX (HTML_TAG_NAME)
    '#67A37C': '#8C8C8C',  # etiquetas de JSDoc (DEFAULT_DOC_COMMENT_TAG)
    '#32B8AF': '#4A86E8',  # labels
    '#73BD79': '#067D17',  # diff: añadido
    '#70AEFF': '#1750EB',  # diff: cambiado
}
# Interfaz: los 4 colores del tema oscuro que no salen de una clave de Islands Dark.
UI_OVERRIDES = {
    'editor.selectionBackground': '#A6D2FF',          # SELECTION_BACKGROUND del esquema Light
    'terminal.selectionBackground': '#A6D2FF',
    'editor.inactiveSelectionBackground': '#A6D2FF80',
    'debugIcon.breakpointForeground': '#E55765',      # punto rojo de breakpoint (igual en Light)
    # Sin clave equivalente en Islands Light (IntelliJ usa el valor por defecto del código, el de IntelliJ Light):
    'editor.findMatchBackground': '#FCD47E',          # TEXT_SEARCH_RESULT_ATTRIBUTES del esquema Light
    'editorError.foreground': '#F50000',              # onda de error (como BAD_CHARACTER en Light)
    'editorInlayHint.foreground': '#808080',
    'editorInlayHint.parameterForeground': '#808080',
    'editorInlayHint.typeForeground': '#808080',
    # Marco de la ventana (ToolWindow.Stripe / StatusBar / MainToolbar.background de Islands Light = #E9EAEE).
    # En oscuro el marco y los popups comparten color, y la votación no siempre acierta con estas.
    'activityBar.background': '#E9EAEE',
    'statusBar.background': '#E9EAEE',
    'statusBar.noFolderBackground': '#E9EAEE',
    'statusBar.debuggingBackground': '#E9EAEE',
    'statusBarItem.remoteBackground': '#E9EAEE',
    'commandCenter.background': '#E9EAEE',
    'tab.unfocusedActiveBackground': '#E9EAEE',       # activa de otro grupo: gris, como en oscuro
    # Terminal: ANSI de IntelliJ Light, legibles sobre blanco (la traducción daba negros claros y cian azules).
    'terminal.ansiBlack': '#000000',
    'terminal.ansiBrightBlack': '#6C707E',
    'terminal.ansiRed': '#F50000',
    'terminal.ansiBrightRed': '#D1364A',
    'terminal.ansiGreen': '#067D17',
    'terminal.ansiBrightGreen': '#267A35',
    'terminal.ansiYellow': '#8A6200',
    'terminal.ansiBrightYellow': '#7A5600',
    'terminal.ansiBlue': '#0033B3',
    'terminal.ansiBrightBlue': '#2F5EB9',
    'terminal.ansiMagenta': '#871094',
    'terminal.ansiBrightMagenta': '#643CB8',
    'terminal.ansiCyan': '#007E8A',
    'terminal.ansiBrightCyan': '#00838F',
    'terminal.ansiWhite': '#080808',                  # "blanco" sobre fondo blanco: se escribe oscuro
    'terminal.ansiBrightWhite': '#000000',
    # Grises translúcidos, info y regla de errores: sirven igual sobre fondo claro.
    'scrollbarSlider.background': '#80808059',
    'scrollbarSlider.hoverBackground': '#8080808C',
    'scrollbarSlider.activeBackground': '#808080A6',
    'editorInfo.foreground': '#857042',
    'editorOverviewRuler.errorForeground': '#D64D5B',
}


# ------------------------------------------------------------------ lectura de IntelliJ

def read_jar(jar, names):
    with zipfile.ZipFile(jar) as z:
        return {n: z.read(n).decode('utf-8') for n in names}


def norm(h):
    h = h.lstrip('#').upper()
    return '#' + (h.rjust(6, '0') if len(h) < 6 else h)


HEX = re.compile(r'^#?[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$')


def flatten(ui, prefix='', out=None):
    out = {} if out is None else out
    for k, v in ui.items():
        key = f'{prefix}.{k}' if prefix else k
        if isinstance(v, dict):
            flatten(v, key, out)
        else:
            out[key] = v
    return out


def theme_colors(files, chain):
    """Claves de la interfaz ya resueltas a hex, siguiendo la herencia del tema (hijo pisa al padre)."""
    palette, ui = {}, {}
    for name in reversed(chain):
        t = json.loads(re.sub(r'(?m)^\s*//.*$', '', files[name]))
        palette.update(t.get('colors', {}))
        ui.update(flatten(t.get('ui', {})))

    def color(v, depth=0):
        if not isinstance(v, str) or depth > 10:
            return None
        if HEX.match(v) and (v.startswith('#') or len(v) in (6, 8)):
            return norm(v)
        return color(palette[v], depth + 1) if v in palette else None

    out = {k: c for k, v in ui.items() if (c := color(v))}
    out.update({'@' + k: c for k, v in palette.items() if (c := color(v))})
    return out


def scheme_colors(xml_texts):
    """Colores de un esquema de editor: 'C:NOMBRE' (colores) y 'A:ATRIBUTO.FOREGROUND|BACKGROUND|…'."""
    out = {}
    for text in xml_texts:
        root = ET.fromstring(text)
        colors = root.find('colors')
        for o in (colors.findall('option') if colors is not None else []):
            if o.get('value'):
                out['C:' + o.get('name')] = norm(o.get('value'))
        attrs = root.find('attributes')
        for o in (attrs.findall('option') if attrs is not None else []):
            val = o.find('value')
            for p in (val.findall('option') if val is not None else []):
                if p.get('value') and p.get('name') in ('FOREGROUND', 'BACKGROUND', 'EFFECT_COLOR', 'ERROR_STRIPE_COLOR'):
                    out[f"A:{o.get('name')}.{p.get('name')}"] = norm(p.get('value'))
    return out


def load_intellij():
    res = os.path.join(APP, 'Contents/lib/intellij.platform.resources.jar')
    js = os.path.join(APP, 'Contents/plugins/javascript-plugin/lib/modules/intellij.javascript.backend.jar')
    if not os.path.exists(js):  # la ubicación del módulo JS cambió entre versiones
        js = next((os.path.join(d, f) for d, _, fs in os.walk(os.path.join(APP, 'Contents/plugins/javascript-plugin'))
                   for f in fs if f == 'intellij.javascript.backend.jar'), None)
    names = {
        'Islands Dark': 'themes/islands/ManyIslandsDark.theme.json',
        'ExperimentalDark': 'themes/expUI/expUI_dark.theme.json',
        'Islands Light': 'themes/islands/ManyIslandsLight.theme.json',
        'ExperimentalLightWithLightHeader': 'themes/expUI/expUI_light_with_light_header.theme.json',
        'ExperimentalLight': 'themes/expUI/expUI_light.theme.json',
    }
    files = read_jar(res, list(names.values()) + ['themes/islands/IslandSchemeDark.xml', 'themes/expUI/expUI_lightScheme.xml'])
    themes = {k: files[v] for k, v in names.items()}
    jsx = read_jar(js, ['colorSchemes/Darcula.xml', 'colorSchemes/Default.xml']) if js else {}
    dark = {**theme_colors(themes, ['Islands Dark', 'ExperimentalDark']),
            **scheme_colors([jsx.get('colorSchemes/Darcula.xml', '<s/>'), files['themes/islands/IslandSchemeDark.xml']])}
    light = {**theme_colors(themes, ['Islands Light', 'ExperimentalLightWithLightHeader', 'ExperimentalLight']),
             **scheme_colors([jsx.get('colorSchemes/Default.xml', '<s/>'), files['themes/expUI/expUI_lightScheme.xml']])}
    return dark, light


# ------------------------------------------------------------------ traducción

def words(key):
    key = re.sub(r'([a-z])([A-Z])', r'\1 \2', key.replace('@', ''))
    return {w for w in re.split(r'[^A-Za-z]+', key.lower()) if len(w) > 2}


SYNONYMS = {'sidebar': {'tool', 'window'}, 'activitybar': {'stripe', 'tool'}, 'panel': {'tool', 'window'},
            'titlebar': {'main', 'toolbar', 'header'}, 'statusbar': {'status', 'bar'}, 'list': {'tree', 'list'},
            'shell': {'main', 'window'}, 'surface': {'main', 'window'},
            'editor': {'editor', 'text'}, 'input': {'text', 'field'}, 'dropdown': {'combo', 'box'},
            'quickinput': {'popup', 'search'}, 'menu': {'popup', 'menu'}, 'widget': {'popup'}}


def score(vs_key, ij_key):
    a = words(vs_key)
    # Sinónimos por palabra y por el prefijo entero de la clave de VS Code ("activityBar" → activitybar).
    for w in list(a) + [vs_key.split('.')[0].lower()]:
        a |= SYNONYMS.get(w, set())
    return len(a & words(ij_key))


def translate_ui(colors, dark, light):
    byhex = collections.defaultdict(list)
    for k, v in dark.items():
        byhex[v[:7]].append(k)
    out, report = {}, []
    for key, val in colors.items():
        if key in UI_OVERRIDES:
            out[key] = UI_OVERRIDES[key]
            continue
        h, alpha = norm(val)[:7], norm(val)[7:]
        cands = [k for k in byhex.get(h, []) if k in light]
        if not cands:
            out[key] = val
            report.append(f'sin equivalente: {key} {val}')
            continue
        # Una clave con el mismo significado (barra de actividad ↔ ToolWindow.Stripe) pesa mucho más que las
        # que solo comparten el color: en oscuro el marco y los popups son ambos #26282C; en claro, no.
        votes = collections.Counter()
        for k in cands:
            votes[light[k][:9]] += 1 + 25 * score(key, k)
        best = votes.most_common(1)[0][0]
        if alpha and len(best) == 7:
            best += alpha
        out[key] = best
    return out, report


TOKEN_PRIORITY = ('A:DEFAULT_', 'A:JS.', 'A:')
# En Islands Dark varios significados comparten color (p. ej. palabras clave y escapes de string, ambos
# naranja); estos atributos ganan, en este orden, porque son los que dan nombre al color.
PREFERRED = ['DEFAULT_KEYWORD', 'DEFAULT_STRING', 'DEFAULT_NUMBER', 'DEFAULT_LINE_COMMENT', 'DEFAULT_DOC_COMMENT',
             'DEFAULT_FUNCTION_DECLARATION', 'DEFAULT_INSTANCE_METHOD', 'DEFAULT_INSTANCE_FIELD', 'DEFAULT_CONSTANT',
             'DEFAULT_METADATA', 'DEFAULT_IDENTIFIER', 'TEXT']


def translate_token(hexval, dark, light):
    h = norm(hexval)[:7]
    if h in TOKEN_OVERRIDES:
        return TOKEN_OVERRIDES[h]
    keys = [k for k, v in dark.items() if k.startswith('A:') and k.endswith('.FOREGROUND') and v[:7] == h]
    for name in PREFERRED:
        k = f'A:{name}.FOREGROUND'
        if k in keys and k in light:
            return light[k][:7]
    for prefix in TOKEN_PRIORITY:
        for k in sorted(keys):
            if k.startswith(prefix) and k in light:
                return light[k][:7]
    return None


def main():
    dark, light = load_intellij()
    src = json.load(open(SRC, encoding='utf-8'))
    theme = copy.deepcopy(src)
    theme['name'] = 'Islands Light (IntelliJ)'
    theme['type'] = 'light'
    theme['colors'], report = translate_ui(src['colors'], dark, light)

    missing = set()

    def tok(v):
        t = translate_token(v, dark, light)
        if not t:
            missing.add(v)
            return v
        return t + norm(v)[7:]

    for rule in theme.get('tokenColors', []):
        s = rule.get('settings', {})
        if 'foreground' in s:
            s['foreground'] = tok(s['foreground'])
    for k, v in list(theme.get('semanticTokenColors', {}).items()):
        if isinstance(v, str):
            theme['semanticTokenColors'][k] = tok(v)
        elif 'foreground' in v:
            v['foreground'] = tok(v['foreground'])

    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(theme, f, indent=2, ensure_ascii=False)
        f.write('\n')
    print(f'{OUT}: {len(theme["colors"])} colores de interfaz, {len(theme.get("tokenColors", []))} reglas de código')
    for line in report:
        print('  ' + line)
    for v in sorted(missing):
        print(f'  color de código sin equivalente (se deja igual): {v}')


if __name__ == '__main__':
    main()

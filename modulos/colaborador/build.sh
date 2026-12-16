#!/usr/bin/env bash
# Build: modulos/colaborador
# Uso: bash modulos/colaborador/build.sh
# Gera index.html a partir de src/estrutura.html + src/styles.css + src/app.js

set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
SRC="$DIR/src"
OUT="$DIR/index.html"

python3 - "$SRC/estrutura.html" "$SRC/styles.css" "$SRC/app.js" "$OUT" <<'PYEOF'
import sys

estrutura_path, css_path, js_path, out_path = sys.argv[1:]

estrutura = open(estrutura_path, encoding='utf-8').read()
css       = open(css_path,       encoding='utf-8').read()
js        = open(js_path,        encoding='utf-8').read()

resultado = estrutura.replace(
    '<!-- BUILD:CSS -->',
    '<style>\n' + css + '\n</style>'
).replace(
    '<!-- BUILD:JS -->',
    '<script>\n' + js + '\n</script>'
)

open(out_path, 'w', encoding='utf-8').write(resultado)
PYEOF

echo "✓ Build concluído: $OUT"

#!/usr/bin/env bash
# Rebuilds the committed WOFF2 files in src/fonts/ from the official open-source sources. Needs: git, npm, python3 with fonttools + brotli
# (pip install fonttools brotli). Run only when a font is updated; the output is committed, the build never runs this.
#   Montserrat: https://github.com/JulietaUla/Montserrat (SIL OFL 1.1), file fonts/variable/Montserrat[wght].ttf
#   Geist Mono: npm package "geist" (Vercel, SIL OFL 1.1), file dist/fonts/geist-mono/GeistMono-Variable.ttf
set -euo pipefail
W=$(mktemp -d); cd "$W"
git clone -q --depth 1 https://github.com/JulietaUla/Montserrat.git mont; git -C mont log -1 --format='Montserrat commit %H'
npm pack geist@1.10.0 --silent >/dev/null; tar xzf geist-*.tgz
LATIN="U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"
EXT="U+0100-0130,U+0132-0151,U+0154-024F,U+02C7,U+02D8-02DB,U+02DD,U+1E9E,U+20A0-20AB,U+20AD-20BF"
python3 - <<'P'
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
instancer.instantiateVariableFont(TTFont('mont/fonts/variable/Montserrat[wght].ttf'),{'wght':(400,800)}).save('mont.ttf')
instancer.instantiateVariableFont(TTFont('package/dist/fonts/geist-mono/GeistMono-Variable.ttf'),{'wght':(400,600)}).save('geist.ttf')
P
OUT="$OLDPWD/src/fonts"
for r in latin:"$LATIN" latin-ext:"$EXT"; do n=${r%%:*}; u=${r#*:}
  pyftsubset mont.ttf  --unicodes="$u" --flavor=woff2 --layout-features='kern,ccmp,locl,mark,mkmk,tnum,lnum,case' --no-hinting --desubroutinize --output-file="$OUT/montserrat/Montserrat-Variable-$n.woff2" 2>/dev/null
  pyftsubset geist.ttf --unicodes="$u" --flavor=woff2 --layout-features='kern,ccmp,locl,tnum,zero' --no-hinting --desubroutinize --output-file="$OUT/geist-mono/GeistMono-Variable-$n.woff2" 2>/dev/null
done
ls -l "$OUT"/*/*.woff2

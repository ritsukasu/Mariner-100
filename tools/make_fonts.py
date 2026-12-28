"""Cuts a static Syne Bold for Blender and a tiny outline JSON for the web fallback model.
Needs: pip install fonttools brotli skia-pathops. Only rerun it to change the lettering."""
import json, sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont, OverlapMode
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.basePen import decomposeQuadraticSegment

root = Path(__file__).resolve().parent.parent
src = root / 'node_modules/@fontsource-variable/syne/files/syne-latin-wght-normal.woff2'
font = TTFont(src)
font = instantiateVariableFont(font, {'wght': 700}, overlap=OverlapMode.REMOVE)
font.flavor = None
# Syne's default figures drop below the line. A dial needs even ones, so make the lining set the default.
for table in font['cmap'].tables:
    for code in range(ord('0'), ord('9') + 1):
        if code in table.cmap: table.cmap[code] = table.cmap[code].removesuffix('.lf') + '.lf'
font.save(root / 'blender/fonts/Syne-Bold.ttf')

CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 +-./'
gs, cmap = font.getGlyphSet(), font.getBestCmap()
glyphs = {}
for ch in CHARS:
    name = cmap[ord(ch)]
    pen = DecomposingRecordingPen(gs)
    gs[name].draw(pen)
    out = []
    for op, args in pen.value:
        if op == 'moveTo': out += ['m', *args[0]]
        elif op == 'lineTo': out += ['l', *args[0]]
        elif op == 'qCurveTo':
            for ctrl, end in decomposeQuadraticSegment(args):
                out += ['q', *end, *ctrl]
        elif op == 'curveTo': out += ['b', *args[2], *args[0], *args[1]]
    glyphs[ch] = {'ha': gs[name].width, 'o': ' '.join(str(round(v)) if not isinstance(v, str) else v for v in out)}
data = {'glyphs': glyphs, 'familyName': 'Syne Bold', 'resolution': font['head'].unitsPerEm,
        'ascender': font['hhea'].ascent, 'descender': font['hhea'].descent, 'underlineThickness': 50,
        'boundingBox': {'xMin': 0, 'yMin': font['hhea'].descent, 'xMax': 1000, 'yMax': font['hhea'].ascent}}
(root / 'src/watch').mkdir(parents=True, exist_ok=True)
(root / 'src/watch/syne-outlines.json').write_text(json.dumps(data, separators=(',', ':')))

"""Rebuild every table felt from the green suede's texture, in a colour given
per felt. Run from the repo root: python3 scripts/level-art/felts_from_green.py
Colours are the average of each felt as it was before the swap (2026-12-14)."""
from PIL import Image, ImageStat

T = 'assets/tables/'
COLOURS = {
    'gray-suede.png': (70, 68, 74),
    'orange-suede.png': (188, 61, 7),
    'blue-suede.png': (25, 84, 196),
    'purple-suede.png': (123, 43, 132),
    'yellow-suede.png': (220, 139, 20),
    'modern/graphite-suede.jpg': (55, 50, 47),
}

light = Image.open(T + 'green-suede.png').convert('L')
mean = ImageStat.Stat(light).mean[0]
for name, rgb in COLOURS.items():
    out = Image.merge('RGB', [light.point(lambda v, c=c: min(255, int(v / mean * c + .5))) for c in rgb])
    out.save(T + name, **({'quality': 90} if name.endswith('.jpg') else {'optimize': True}))

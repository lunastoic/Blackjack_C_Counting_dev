"""Bakes the glowing floor path of a painted level map (no SVG in the app).

One PNG pair per segment, cropped to the segment: <key>-path-<n>.png (lit:
white-cyan core, two blurred glows, a bright dot at the midpoint) and
<key>-path-<n>-dim.png (core only; the app shows it at 25%). Both are masked
by the pedestal silhouettes, so the path reads as running underneath them.

Prints the crop boxes for src/constants/paintedMaps.ts. The pedestal table
below must match the one there.

    python3 scripts/level-art/painted_path.py
"""
import os

from PIL import Image, ImageChops, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'maps', 'painted')
W, H = 950, 1650   # design canvas
S = 2              # baked pixels per design pixel
PAD = 44           # room for the glow round a segment

# (top-surface centre x, y, pedestal width, front-face centre y)
MAPS = {
    'luna-luxe': {
        'top': 0.5,
        'glow': (255, 170, 40),
        'core': (255, 244, 214),
        'pedestals': [(511, 1430, 206, 1489), (260, 1292, 198, 1351), (642, 1166, 192, 1223),
                      (452, 1064, 189, 1119), (334, 944, 180, 995), (566, 864, 169, 910)],
    },
    'europa': {
        'top': 0.34,   # the top surface's height for its width
        'glow': (40, 200, 255),
        'core': (225, 250, 255),
        'pedestals': [(220, 1139, 193, 1197), (581, 1064, 182, 1125), (300, 910, 175, 967),
                      (645, 836, 170, 887), (390, 700, 160, 747), (705, 631, 153, 671)],
    },
    'inferno': {
        'top': 0.34,
        'glow': (255, 130, 20),
        'core': (255, 236, 200),
        'pedestals': [(225, 1199, 206, 1262), (600, 1070, 200, 1130), (270, 951, 195, 1010),
                      (646, 826, 188, 882), (298, 700, 188, 756), (652, 563, 185, 617)],
    },
    'ganymede': {
        'top': 0.45,
        'glow': (170, 80, 255),
        'core': (242, 228, 255),
        'pedestals': [(220, 1180, 186, 1250), (583, 1064, 175, 1127), (228, 921, 165, 981),
                      (648, 843, 161, 901), (323, 723, 152, 776), (670, 635, 151, 685)],
    },
    'titan': {
        'top': 0.34,
        'glow': (255, 185, 40),
        'core': (255, 246, 212),
        'pedestals': [(580, 1268, 145, 1298), (284, 1107, 130, 1135), (622, 1000, 122, 1026),
                      (327, 880, 117, 905), (685, 788, 112, 812), (477, 683, 112, 706)],
    },
}


def silhouettes(peds, top):
    """White where a pedestal stands: top ellipse, body, bottom ellipse (a few px proud)."""
    m = Image.new('L', (W * S, H * S), 0)
    d = ImageDraw.Draw(m)
    for x, y, w, face in peds:
        rx, ry = w / 2 + 3, w * top / 2 + 3
        bottom = 2 * face - y - w * top
        for cy in (y, bottom):
            d.ellipse([(x - rx) * S, (cy - ry) * S, (x + rx) * S, (cy + ry) * S], fill=255)
        d.rectangle([(x - rx) * S, y * S, (x + rx) * S, bottom * S], fill=255)
    return m


def curve(a, b, n=160):
    """An S-curve leaving and arriving level: control points half the run along."""
    (x0, y0), (x1, y1) = a, b
    c0, c1 = (x0 + (x1 - x0) * 0.5, y0), (x1 - (x1 - x0) * 0.5, y1)
    pts = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        pts.append(tuple((u**3 * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t**3 * p3) * S
                         for p0, p1, p2, p3 in zip(a, c0, c1, b)))
    return pts


def stroke(pts, width, blur=0, dot=None):
    m = Image.new('L', (W * S, H * S), 0)
    d = ImageDraw.Draw(m)
    d.line(pts, fill=255, width=int(width * S), joint='curve')
    if dot:
        (x, y), r = dot
        d.ellipse([x - r * S, y - r * S, x + r * S, y + r * S], fill=255)
    return m.filter(ImageFilter.GaussianBlur(blur * S)) if blur else m.filter(ImageFilter.GaussianBlur(0.6 * S))


def layer(mask, colour, opacity):
    im = Image.new('RGBA', mask.size, colour + (0,))
    im.putalpha(mask.point(lambda v: int(v * opacity)))
    return im


def main():
    for key, spec in MAPS.items():
        peds = spec['pedestals']
        clear = ImageChops.invert(silhouettes(peds, spec['top']))
        boxes = []
        for i in range(len(peds) - 1):
            a, b = (peds[i][0], peds[i][3]), (peds[i + 1][0], peds[i + 1][3])
            pts = curve(a, b)
            mid = pts[len(pts) // 2]
            core = stroke(pts, 5)
            lit = layer(stroke(pts, 26, 20), spec['glow'], 0.5)
            lit = Image.alpha_composite(lit, layer(stroke(pts, 12, 7, (mid, 12)), spec['glow'], 0.85))
            lit = Image.alpha_composite(lit, layer(stroke(pts, 5, 0, (mid, 7)), spec['core'], 1))
            dim = layer(core, spec['core'], 1)
            x0, x1 = min(a[0], b[0]) - PAD, max(a[0], b[0]) + PAD
            y0, y1 = min(a[1], b[1]) - PAD, max(a[1], b[1]) + PAD
            box = (int(x0 * S), int(y0 * S), int(x1 * S), int(y1 * S))
            for im, name in ((lit, f'{key}-path-{i + 1}.png'), (dim, f'{key}-path-{i + 1}-dim.png')):
                alpha = ImageChops.multiply(im.getchannel('A'), clear)
                im.putalpha(alpha)
                im.crop(box).save(os.path.join(OUT, name), optimize=True)
            boxes.append(f'{{ x: {x0:g}, y: {y0:g}, width: {x1 - x0:g}, height: {y1 - y0:g} }}')
        print(f"  {key}: paths: [{', '.join(boxes)}],")


if __name__ == '__main__':
    main()

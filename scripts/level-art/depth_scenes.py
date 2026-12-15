"""Render the shadow-box level-map scenes (canvas mock-ups in depth-src/) to
assets/maps/depth/<artKey>.jpg and print the chip / reward coordinates used by
src/constants/depthMaps.ts. The level names and stars are stripped: the app
draws those live. Needs Google Chrome and Pillow.

    python3 scripts/level-art/depth_scenes.py
"""
import os, re, subprocess, sys, tempfile
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'depth-src')
OUT = os.path.join(HERE, '..', '..', 'assets', 'maps', 'depth')
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
MAPS = [('Map1-Luna-v12', 'luna-luxe'), ('Map2-Io-v12-row', 'inferno'), ('Map3-Europa-v12', 'europa'),
        ('Map4-Ganymede-v12', 'ganymede'), ('Map5-Titan-v12', 'titan'), ('Map6-Kepler-v12', 'kepler')]
W, H, SCALE = 365, 700, 3


def cubic(p, t):
    u = 1 - t
    return tuple(u**3 * p[0][i] + 3 * u * u * t * p[1][i] + 3 * u * t * t * p[2][i] + t**3 * p[3][i] for i in (0, 1))


def main():
    os.makedirs(OUT, exist_ok=True)
    tmp = tempfile.mkdtemp()
    for name, key in MAPS:
        html = open(os.path.join(SRC, name + '.dc.html')).read()
        helmet = re.search(r'<helmet>(.*?)</helmet>', html, re.S).group(1)
        svg = re.search(r'<svg role="img".*?viewBox="0 0 365 700".*?</svg>', html, re.S).group(0)
        # keep the chip numerals, drop the level names and star rows
        svg = re.sub(r'<text [^>]*font-size="1[0-3][\d.]*"[^>]*>.*?</text>\s*', '', svg, flags=re.S)
        svg = re.sub(r'style="[^"]*"', "style=\"display:block;width:365px;height:700px;font-family:'Jersey 25',sans-serif\"", svg, count=1)
        page = os.path.join(tmp, key + '.html')
        open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8">' + helmet +
                              '</head><body style="margin:0;background:#000">' + svg + '</body></html>')
        png = os.path.join(tmp, key + '.png')
        subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', f'--window-size={W},{H}',
                        f'--force-device-scale-factor={SCALE}', '--virtual-time-budget=5000', f'--screenshot={png}',
                        'file://' + page], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        im = Image.open(png).convert('RGB')
        assert im.size == (W * SCALE, H * SCALE), im.size
        im.save(os.path.join(OUT, key + '.jpg'), quality=86, optimize=True)
        chips = {}
        for n, x, y, s in re.findall(r'chip(\d)" transform="translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)', html):
            chips[int(n)] = (float(x), float(y), float(s))
        d = re.search(r'<g fill="none" stroke-linecap="round" stroke-linejoin="round">\s*<path d="([^"]+)"', html).group(1)
        nums = [float(v) for v in re.findall(r'-?[\d.]+', d)]
        pts = [(nums[i], nums[i + 1]) for i in range(0, len(nums), 2)]
        segs = [[pts[0]] + pts[1:4]] + [[pts[3 * i]] + pts[3 * i + 1:3 * i + 4] for i in range(1, (len(pts) - 1) // 3)]
        r1, r2 = cubic(segs[0], .5), cubic(segs[2], .5)
        row = ', '.join(f'{{ x: {chips[n][0]:g}, y: {chips[n][1]:g}, scale: {chips[n][2]:g} }}' for n in range(1, 7))
        print(f"  '{key}': {{\n    chips: [{row}],\n    rewards: [{{ x: {r1[0]:.0f}, y: {r1[1]:.0f} }}, {{ x: {r2[0]:.0f}, y: {r2[1]:.0f} }}],\n  }},")


if __name__ == '__main__':
    sys.exit(main())

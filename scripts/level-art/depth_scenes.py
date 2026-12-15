"""Render the shadow-box level-map scenes (canvas mock-ups in depth-src/) to
assets/maps/depth/<artKey>.jpg (table open: lit "Blackjack Table" sign, glowing
doors) and <artKey>-locked.jpg (casino dimmed, unlit sign, big lock over the
doors), and print the chip / reward coordinates used by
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

# ---- The table sign on the casino (approved mock-ups "BldgA…" on the canvas) ----
# Each casino's main doorway, in scene units; the sign sits above it at x 100–264, y 196–236.
DOORS = {
    'a': 'M168 266 V250 a14 8 0 0 1 28 0 V266Z',
    'b': 'M162 266 V237 a20 20 0 0 1 40 0 V266Z',
    'c': 'M171 266 V242 Q171 229 182 221 Q193 229 193 242 V266Z',
    'd': 'M173 264 V246 a9 9 0 0 1 18 0 V264Z',
    'e': 'M168 266 V257 a14 6 0 0 1 28 0 V266Z',
    'f': 'M170 266 V240 a12 12 0 0 1 24 0 V266Z',
}
# The sign box per casino: outline, fills, rim, glow, text and bulb colours, and its ornaments.
SIGNS = {
    'b': dict(path='M100 200 L104 196 H168 L182 187 L196 196 H260 L264 200 V232 L260 236 H104 L100 232Z', fill='#3A1206', fill2='#7A2408', rim='#FF8A2A', glow='#FF6A1A', t1='#FFF1D6', t2='#FFB347', bulb='#FFC56A',
              extra='<path d="M176 193.5 q6 -9 6 -13 q6 6 6 13Z" fill="#FF8A2A" stroke="#2B1D05" stroke-width=".8"/><path d="M180 193.5 q2 -5 2 -7 q3 3 2.5 7Z" fill="#FFE27A"/>'),
    'c': dict(path='M110 196 H254 L264 206 V226 L254 236 H110 L100 226 V206Z', fill='#0C2A4E', fill2='#1E5C92', rim='#BFE9FF', glow='#8FD6FF', t1='#F4FCFF', t2='#9FE0FF', bulb=None,
              extra='<path d="M108 236 l3 9 l3 -9Z M118 236 l2.5 6 l2.5 -6Z M128 236 l3 11 l3 -11Z M140 236 l2 5 l2 -5Z M220 236 l2 5 l2 -5Z M230 236 l3 11 l3 -11Z M241 236 l2.5 6 l2.5 -6Z M250 236 l3 9 l3 -9Z" fill="#DDF4FF" stroke="#2B5C8A" stroke-width=".6"/><path d="M112 200 l6 6 M252 200 l-6 6" stroke="#FFFFFF" stroke-width=".8" opacity=".7"/>'),
    'd': dict(path='M100 236 V198 H112 L182 184 L252 198 H264 V236Z', fill='#2A1D52', fill2='#4A3590', rim='#E8C76A', glow='#C9A8FF', t1='#FFF6DC', t2='#D9C8FF', bulb=None,
              extra='<path d="M103.5 201 V233 M107 201 V233 M257 201 V233 M260.5 201 V233" stroke="#E8C76A" stroke-width="1" opacity=".85"/><circle cx="182" cy="191.5" r="2.4" fill="#E8C76A" stroke="#2B1D05" stroke-width=".7"/>'),
    'e': dict(path='M100 236 V208 Q100 198 110 198 H146 Q182 178 218 198 H254 Q264 198 264 208 V236Z', fill='#0C3A34', fill2='#167A68', rim='#7FE3C8', glow='#5FE0C0', t1='#F2FFF9', t2='#B8F5DF', bulb=None,
              extra='<path d="M158 195 Q182 184 206 195" fill="none" stroke="#B8F5DF" stroke-width=".8" opacity=".8"/><path d="M182 186 V196 M170 190.5 V197 M194 190.5 V197" stroke="#B8F5DF" stroke-width=".6" opacity=".6"/>'),
    'f': dict(path='M100 236 V197 H110 L117 187 L124 197 H170 L182 183 L194 197 H240 L247 187 L254 197 H264 V236Z', fill='#120E08', fill2='#2E2208', rim='#FFD23F', glow='#FFD23F', t1='#FFE27A', t2='#FFF6DC', bulb='#FFF1B0',
              extra='<circle cx="117" cy="186" r="1.8" fill="#FFD23F" stroke="#2B1D05" stroke-width=".6"/><circle cx="182" cy="182" r="2.2" fill="#FFD23F" stroke="#2B1D05" stroke-width=".6"/><circle cx="247" cy="186" r="1.8" fill="#FFD23F" stroke="#2B1D05" stroke-width=".6"/>'),
}
BIG_LOCK = ('<g transform="translate(182 241) scale(3.2)">'
            '<path d="M-4 -1 V-5 a4 4 0 0 1 8 0 V-1" fill="none" stroke="#2B1D05" stroke-width="3.4"/>'
            '<path d="M-4 -1 V-5 a4 4 0 0 1 8 0 V-1" fill="none" stroke="#F3ECD9" stroke-width="2.2"/>'
            '<rect x="-6.5" y="-.9" width="13" height="10" rx="2" fill="#2B1D05" opacity=".55"/>'
            '<rect x="-6.5" y="-1.5" width="13" height="10" rx="2" fill="#F2C445" stroke="#2B1D05" stroke-width="1"/>'
            '<rect x="-5.4" y="5.6" width="10.8" height="1.9" rx=".9" fill="#C9971F"/>'
            '<circle cx="0" cy="2.6" r="1.5" fill="#2B1D05"/><rect x="-.6" y="2.6" width="1.2" height="3" fill="#2B1D05"/></g>')


def mix(a, b, t):
    A, B = ([int(h.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)] for h in (a, b))
    return '#%02X%02X%02X' % tuple(round(A[i] * (1 - t) + B[i] * t) for i in range(3))


def sign_text(y, s, size, fill, spacing):
    return f'<text x="182" y="{y}" text-anchor="middle" font-size="{size}" letter-spacing="{spacing}" fill="{fill}">{s}</text>'


def sign(p, lit):
    """The "Blackjack Table" box over the doors: Luna Luxe's marquee, or the casino's own."""
    sub = 'OPEN · TAP TO PLAY' if lit else 'OPENS AFTER LEVEL 6'
    if p == 'a':
        fill, rim, bulb, t1, t2 = ('#5A1F2A', '#F2C445', '#FFF6C8', '#FFF6DC', '#FFD23F') if lit else ('#1B1418', '#6B5A3A', '#4A4338', '#A8A398', '#D8C792')
        o = '<rect x="97" y="193" width="170" height="46" rx="5" fill="#FFD970" opacity=".55" filter="url(#a10b3)"/>' if lit else ''
        o += f'<rect x="100" y="196" width="164" height="40" rx="4.5" fill="{fill}" stroke="#2B1D05" stroke-width="1.8"/>'
        o += f'<rect x="101.6" y="197.6" width="160.8" height="36.8" rx="3.2" fill="none" stroke="{rim}" stroke-width="1"/>'
        for i in range(18):
            cx = 104 + 156 * i / 17
            o += f'<circle cx="{cx:.1f}" cy="198.2" r="1" fill="{bulb}"/><circle cx="{cx:.1f}" cy="233.8" r="1" fill="{bulb}"/>'
        return o + sign_text(215.5, 'BLACKJACK TABLE', 19, t1, 1.4) + sign_text(228.5, sub, 11, t2, 1.8)
    t = dict(SIGNS[p])
    extra = t['extra']
    if not lit:
        t['fill'], t['fill2'] = mix(t['fill'], '#15151A', .62), mix(t['fill2'], '#15151A', .62)
        t['rim'] = mix(t['rim'], '#4A4A50', .6)
        t['bulb'] = mix(t['bulb'], '#4A4A50', .6) if t['bulb'] else None
        t['t1'], t['t2'] = mix(t['t1'], '#8E8C88', .7), mix(t['t2'], '#B5AE9C', .55)
        extra = f'<g opacity=".45">{extra}</g>'
    gid = f'{p}sign'
    o = (f'<defs><linearGradient id="{gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{t["fill2"]}"/>'
         f'<stop offset="1" stop-color="{t["fill"]}"/></linearGradient></defs>')
    if lit:
        o += f'<path d="{t["path"]}" fill="{t["glow"]}" stroke="{t["glow"]}" stroke-width="7" opacity=".55" filter="url(#{p}10b3)"/>'
    o += f'<path d="{t["path"]}" fill="url(#{gid})" stroke="#2B1D05" stroke-width="4" stroke-linejoin="round"/>'
    o += f'<path d="{t["path"]}" fill="none" stroke="{t["rim"]}" stroke-width="1.1" stroke-linejoin="round"/>' + extra
    if t['bulb']:
        o += ''.join(f'<circle cx="{105 + 154 * i / 17:.1f}" cy="233.3" r=".9" fill="{t["bulb"]}"/>' for i in range(18))
    return o + sign_text(216, 'BLACKJACK TABLE', 19, t['t1'], 1.4) + sign_text(229, sub, 11, t['t2'], 1.8)


def with_table(svg, p, lit):
    """Adds the table sign to a scene: open (lit sign, glowing doors) or locked (dim casino, big lock)."""
    door = DOORS[p]
    if lit:
        rim = '#F2C445' if p == 'a' else SIGNS[p]['rim']
        over = (f'<g><ellipse cx="182" cy="266" rx="78" ry="16" fill="#FFD970" opacity=".55" filter="url(#{p}10b6)"/>'
                f'<path d="M168 268 H196 L232 304 H132Z" fill="#FFE27A" opacity=".28" filter="url(#{p}10b3)"/>'
                f'<path d="{door}" fill="#FFF6D0"/><path d="{door}" fill="#FFE27A" opacity=".8" filter="url(#{p}10b3)"/>'
                '<path d="M182 248 V266" stroke="#B98A1E" stroke-width=".8"/>'
                f'{sign(p, True)}<path d="M175 238 H189 L182 245Z" fill="{rim}" stroke="#2B1D05" stroke-width="1"/></g>')
    else:
        # the casino's own groups sit between the warm sky glow and the horizon haze
        i = svg.index('/>', svg.index(f'url(#{p}10warm)"')) + 2
        j = svg.rindex('<rect', 0, svg.index(f'url(#{p}10haze)"'))
        svg = svg[:i] + f'<g filter="url(#{p}Dim)">' + svg[i:j] + '</g>' + svg[j:]
        over = (f'<defs><filter id="{p}Dim" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">'
                '<feColorMatrix type="matrix" values=".50 .08 .04 0 0  .05 .50 .05 0 0  .05 .09 .56 0 0  0 0 0 1 0"/></filter></defs>'
                f'<g><path d="{door}" fill="#0A0B12"/>{sign(p, False)}{BIG_LOCK}</g>')
    fg = f'<g filter="url(#{p}12b2)">'
    assert svg.count(fg) == 1, p
    return svg.replace(fg, over + fg)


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
        prefix = re.search(r'url\(#([a-f])10warm\)', svg).group(1)
        for lit, out in ((True, key), (False, key + '-locked')):
            page = os.path.join(tmp, out + '.html')
            open(page, 'w').write('<!doctype html><html><head><meta charset="utf-8">' + helmet +
                                  '</head><body style="margin:0;background:#000">' + with_table(svg, prefix, lit) + '</body></html>')
            png = os.path.join(tmp, out + '.png')
            subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', f'--window-size={W},{H}',
                            f'--force-device-scale-factor={SCALE}', '--virtual-time-budget=5000', f'--screenshot={png}',
                            'file://' + page], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            im = Image.open(png).convert('RGB')
            assert im.size == (W * SCALE, H * SCALE), im.size
            im.save(os.path.join(OUT, out + '.jpg'), quality=86, optimize=True)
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

"""Draws the Dawai Dost icons (teal tile, saffron-and-white capsule) for the web app and Android.
Run from the project folder:  python3 scripts/make-icons.py   (needs: pip install cairocffi)"""
import math
import os
import cairocffi as cairo

TEAL = (0x0F / 255, 0x5E / 255, 0x5A / 255)
AMBER = (0xF5 / 255, 0xB5 / 255, 0x47 / 255)
WHITE = (1, 1, 1)
ROOT = os.path.join(os.path.dirname(__file__), '..')


def rounded(ctx, x, y, w, h, r):
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()


def capsule(ctx, size, scale, color_left=AMBER, color_right=WHITE, outline=None):
    """Diagonal capsule centred in a size x size canvas. scale = capsule length / size."""
    ctx.save()
    ctx.translate(size / 2, size / 2)
    ctx.rotate(-math.pi / 4)
    L = size * scale
    H = L * 0.42
    r = H / 2
    # left half (rounded on the left)
    ctx.new_path()
    ctx.arc(-L / 2 + r, 0, r, math.pi / 2, 3 * math.pi / 2)
    ctx.line_to(0, -r)
    ctx.line_to(0, r)
    ctx.close_path()
    ctx.set_source_rgb(*color_left)
    ctx.fill()
    # right half
    ctx.new_path()
    ctx.move_to(0, -r)
    ctx.arc(L / 2 - r, 0, r, -math.pi / 2, math.pi / 2)
    ctx.line_to(0, r)
    ctx.close_path()
    ctx.set_source_rgb(*color_right)
    ctx.fill()
    ctx.restore()


def tile(size, radius_frac, cap_scale, path, full_bleed=False):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(s)
    ctx.set_source_rgb(*TEAL)
    if full_bleed:
        ctx.paint()
    else:
        rounded(ctx, 0, 0, size, size, size * radius_frac)
        ctx.fill()
    capsule(ctx, size, cap_scale)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    s.write_to_png(path)


def round_icon(size, path):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(s)
    ctx.arc(size / 2, size / 2, size / 2, 0, 2 * math.pi)
    ctx.set_source_rgb(*TEAL)
    ctx.fill()
    capsule(ctx, size, 0.62)
    s.write_to_png(path)


def foreground(size, path):
    """Adaptive icon foreground: transparent, capsule inside the 66% safe zone."""
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(s)
    capsule(ctx, size, 0.6)
    s.write_to_png(path)


def notif(size, path):
    """Status-bar icon: white silhouette on transparent."""
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(s)
    capsule(ctx, size, 0.86, WHITE, WHITE)
    # a thin gap between the halves so the shape reads as a capsule
    ctx.save()
    ctx.translate(size / 2, size / 2)
    ctx.rotate(-math.pi / 4)
    ctx.set_operator(cairo.OPERATOR_CLEAR)
    ctx.rectangle(-size * 0.025, -size, size * 0.05, size * 2)
    ctx.fill()
    ctx.restore()
    s.write_to_png(path)


def splash(w, h, path):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    ctx = cairo.Context(s)
    ctx.set_source_rgb(*TEAL)
    ctx.paint()
    m = min(w, h)
    ctx.translate((w - m * 0.5) / 2, (h - m * 0.5) / 2)
    capsule(ctx, m * 0.5, 0.8)
    s.write_to_png(path)


def main():
    web = os.path.join(ROOT, 'www', 'icons')
    tile(192, 0.22, 0.7, os.path.join(web, 'icon-192.png'))
    tile(512, 0.22, 0.7, os.path.join(web, 'icon-512.png'))
    tile(512, 0, 0.5, os.path.join(web, 'icon-maskable-512.png'), full_bleed=True)
    tile(1024, 0.22, 0.7, os.path.join(ROOT, 'desktop', 'build', 'icon.png'))

    res = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')
    if not os.path.isdir(res):
        print('No android folder yet: run "npx cap add android" first for Android icons.')
        return
    dens = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
    for d, k in dens.items():
        folder = os.path.join(res, 'mipmap-' + d)
        os.makedirs(folder, exist_ok=True)
        tile(int(48 * k), 0.22, 0.7, os.path.join(folder, 'ic_launcher.png'))
        round_icon(int(48 * k), os.path.join(folder, 'ic_launcher_round.png'))
        foreground(int(108 * k), os.path.join(folder, 'ic_launcher_foreground.png'))
        dfolder = os.path.join(res, 'drawable-' + d)
        os.makedirs(dfolder, exist_ok=True)
        notif(int(24 * k), os.path.join(dfolder, 'ic_stat_pill.png'))
    with open(os.path.join(res, 'values', 'ic_launcher_background.xml'), 'w') as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0F5E5A</color>\n</resources>\n')
    import glob
    import struct
    for f in glob.glob(os.path.join(res, 'drawable*', 'splash.png')):
        with open(f, 'rb') as fh:
            w, h = struct.unpack('>II', fh.read(24)[16:24])
        splash(w, h, f)
    print('Icons written.')


if __name__ == '__main__':
    main()

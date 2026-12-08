#!/usr/bin/env python3
"""dApp Store banner (1200x600). Usage: python3 scripts/brand/make-banner.py <out.png> [board-screenshot.png]
Needs the Inter font family (falls back to DejaVu Sans)."""
import os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont


W, H, K = 1200, 600, 2  # draw at 2x
NIGHT = (11, 14, 26); PURPLE = (153, 69, 255); GREEN = (20, 241, 149); INK = (232, 236, 245); DIM = (138, 147, 173); AMBER = (245, 165, 36)

def font(names, size):
    for n in names:
        for d in ('/usr/share/fonts/opentype/inter', '/Library/Fonts', os.path.expanduser('~/Library/Fonts')):
            p = os.path.join(d, n)
            if os.path.exists(p):
                return ImageFont.truetype(p, size * K)
    return ImageFont.truetype('DejaVuSans-Bold.ttf', size * K)

out = sys.argv[1]
shot = sys.argv[2] if len(sys.argv) > 2 else None
im = Image.new('RGBA', (W * K, H * K), NIGHT + (255,))
glow = Image.new('RGBA', im.size, (0, 0, 0, 0)); g = ImageDraw.Draw(glow)
g.ellipse([-200 * K, -150 * K, 700 * K, 750 * K], fill=PURPLE + (60,))
g.ellipse([800 * K, 100 * K, 1400 * K, 700 * K], fill=GREEN + (35,))
im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(140 * K)))
d = ImageDraw.Draw(im)

icon = Image.open(os.path.join(os.path.dirname(__file__), '..', '..', 'docs', 'dapp-store', 'icon-512.png')).convert('RGBA')
icon = icon.resize((120 * K, 120 * K), Image.LANCZOS)
m = Image.new('L', icon.size, 0); ImageDraw.Draw(m).rounded_rectangle([0, 0, icon.size[0] - 1, icon.size[1] - 1], radius=28 * K, fill=255)
im.paste(icon, (70 * K, 90 * K), m)

d.text((70 * K, 240 * K), 'GapWatch', font=font(['InterDisplay-Black.otf', 'Inter-Black.otf', 'Inter-Bold.otf'], 76), fill=INK)
body = font(['Inter-Medium.otf', 'Inter-Regular.otf'], 28)
d.text((72 * K, 340 * K), 'Tokenized stocks on Solana vs the', font=body, fill=DIM)
d.text((72 * K, 378 * K), 'real share price, around the clock.', font=body, fill=DIM)
chip = font(['Inter-SemiBold.otf', 'Inter-Bold.otf'], 20)
x = 72 * K
for label, col in (('xStocks', AMBER), ('Ondo', (125, 211, 252)), ('Backpack', GREEN), ('Securitize', (196, 167, 255))):
    w = d.textlength(label, font=chip) + 32 * K
    d.rounded_rectangle([x, 450 * K, x + w, 492 * K], radius=21 * K, outline=col, width=2 * K)
    d.text((x + 16 * K, 458 * K), label, font=chip, fill=col)
    x += w + 12 * K
d.text((72 * K, 530 * K), 'Data provided by CoinGecko', font=font(['Inter-Regular.otf'], 16), fill=(91, 101, 132))

if shot:
    s = Image.open(shot).convert('RGBA')
    sw = 300 * K; sh = int(s.size[1] * sw / s.size[0])
    s = s.resize((sw, sh), Image.LANCZOS).crop((0, 0, sw, min(sh, 640 * K)))
    frame = Image.new('RGBA', (sw + 20 * K, s.size[1] + 20 * K), (0, 0, 0, 0))
    ImageDraw.Draw(frame).rounded_rectangle([0, 0, frame.size[0] - 1, frame.size[1] + 60 * K], radius=44 * K, fill=(30, 36, 58, 255))
    sm = Image.new('L', s.size, 0); ImageDraw.Draw(sm).rounded_rectangle([0, 0, sw - 1, s.size[1] + 60 * K], radius=36 * K, fill=255)
    frame.paste(s, (10 * K, 10 * K), sm)
    shadow = Image.new('RGBA', im.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([800 * K, 70 * K, 800 * K + frame.size[0], 70 * K + frame.size[1]], radius=44 * K, fill=(0, 0, 0, 160))
    im.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(30 * K)))
    im.alpha_composite(frame, (790 * K, 60 * K))

im.convert('RGB').resize((W, H), Image.LANCZOS).save(out)

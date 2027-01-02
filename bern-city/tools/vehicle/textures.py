"""Textures: tyre (albedo/normal), plates, fabric normal. Everything drawn here, own work."""
import numpy as np, os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.ndimage import gaussian_filter
OUT = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../..') + '/test-out/vehicle/tex/'; os.makedirs(OUT, exist_ok=True)
FB = '/usr/share/fonts/opentype/inter/Inter-Bold.otf'; FD = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'
def normal(h, s, wrap=True):
    m = 'wrap' if wrap else 'edge'; gy, gx = np.gradient(np.pad(h, 1, mode=m)); gx, gy = gx[1:-1, 1:-1] * s, gy[1:-1, 1:-1] * s; n = np.stack([-gx, gy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return Image.fromarray(((n * .5 + .5) * 255).round().astype('uint8'))
def tire():
    """u around (half turn), v across the lathe profile: 0 outer bead .. 1 inner bead"""
    W, H = 1024, 512; im = Image.new('L', (W, H), 128); d = ImageDraw.Draw(im)
    # sidewall lettering; profile fraction .03-.25 is the outer sidewall. Text must read from outside with its top to the tread
    f = ImageFont.truetype(FB, 46); f2 = ImageFont.truetype(FB, 24)
    for y0, flipv in ((0, 0), (H, 1)):
        t = Image.new('L', (W, 110), 128); q = ImageDraw.Draw(t); q.text((60, 26), 'AREON', font=f, fill=215); q.text((240, 42), 'TOURING ECO', font=f2, fill=205); q.text((540, 36), '225/45 R17 94W', font=ImageFont.truetype(FB, 30), fill=205); q.text((840, 44), 'M+S TUBELESS', font=ImageFont.truetype(FB, 18), fill=200)
        for x in range(0, W, 8): q.line((x, 92, x, 108), fill=170, width=3)
        q.line((0, 14, W, 14), fill=190, width=3); q.line((0, 84, W, 84), fill=180, width=3)
        t = t.transpose(Image.FLIP_TOP_BOTTOM); im.paste(t if not flipv else t.transpose(Image.FLIP_TOP_BOTTOM).transpose(Image.FLIP_LEFT_RIGHT), (0, 10 if not flipv else H - 120))
    a = np.asarray(im).astype(float) / 255
    y, x = np.mgrid[0:H, 0:W]; v = y / H; tr = (v > .30) & (v < .70)
    for c, sl, per, wd in ((.345, .5, 32, 5), (.43, -.9, 32, 4), (.5, .9, 32, 3), (.57, -.9, 32, 4), (.655, .5, 32, 5)):
        band = np.abs(v - c) < (.05 if c in (.345, .655) else .03); g = ((x + sl * (y - c*H) * 1.0) % per) < wd; s2 = ((x + per/2 + sl * (y - c*H)) % per) < 1.6; a = np.where(band & (g | s2), .15, a)
    a = gaussian_filter(a, .7, mode='wrap'); normal(a, 5).save(OUT + 'tire_n.png')
    rng = np.random.default_rng(1); n = gaussian_filter(rng.random((H, W)), 3, mode='wrap'); n = (n - n.min()) / np.ptp(n); al = .17 + .05 * n + .10 * (a - .5) + np.where(tr, .05, 0) - .10 * (a < .3)
    rgb = np.stack([al * 1.02, al, al * .97], -1); Image.fromarray((np.clip(rgb, 0, 1) * 255).astype('uint8')).save(OUT + 'tire_c.png')
def bern_shield(s):
    """canton coat of arms, drawn from basic shapes: red field, gold bend, black bear"""
    k = 4; S = s * k; im = Image.new('RGBA', (S, int(S*1.18)), (0, 0, 0, 0)); d = ImageDraw.Draw(im); H = im.size[1]
    mask = Image.new('L', im.size, 0); m = ImageDraw.Draw(mask); m.rectangle((0, 0, S, H*.5), fill=255); m.ellipse((0, 0, S, H-1), fill=255); 
    f = Image.new('RGBA', im.size, (206, 22, 30, 255)); q = ImageDraw.Draw(f); q.polygon([(0, H*.98), (0, H*.60), (S*.72, 0), (S, 0), (S, H*.20), (S*.20, H)], fill=(245, 196, 30, 255))
    P = lambda a: [(x*S, y*H) for x, y in a]; b = (18, 16, 16, 255)
    q.line(P([(.22, .76), (.72, .30)]), fill=b, width=int(.20*S)); q.ellipse((S*.66, H*.15, S*.88, H*.34), fill=b); q.polygon(P([(.80, .17), (.95, .18), (.86, .29)]), fill=b)
    for a, c in (((.34, .62), (.22, .52)), ((.55, .44), (.44, .33)), ((.40, .70), (.50, .80)), ((.62, .46), (.74, .56))): q.line(P([a, c]), fill=b, width=int(.085*S))
    im.paste(f, (0, 0), mask); d.line(P([(0, 0), (1, 0), (1, .5)]), fill=(20, 20, 20, 255), width=k); return im.resize((s, int(s*1.18)), Image.LANCZOS)
def ch_shield(s):
    k = 4; S = s*k; H = int(S*1.18); im = Image.new('RGBA', (S, H), (0, 0, 0, 0)); mask = Image.new('L', im.size, 0); m = ImageDraw.Draw(mask); m.rectangle((0, 0, S, H*.5), fill=255); m.ellipse((0, 0, S, H-1), fill=255); f = Image.new('RGBA', im.size, (218, 20, 28, 255)); q = ImageDraw.Draw(f); c = (S/2, H*.46); a, b = S*.32, S*.105; q.rectangle((c[0]-a, c[1]-b, c[0]+a, c[1]+b), fill='white'); q.rectangle((c[0]-b, c[1]-a, c[0]+b, c[1]+a), fill='white'); im.paste(f, (0, 0), mask); return im.resize((s, int(s*1.18)), Image.LANCZOS)
def plates(num='302 727', name='plate', canton='BE'):
    """atlas: rear 500x110 in the upper part, front 300x80 below"""
    W, H = 1024, 512; im = Image.new('RGB', (W, H), (236, 237, 234)); d = ImageDraw.Draw(im); ink = (14, 14, 16)
    def txt(cx, cy, w, h, t):
        f = ImageFont.truetype(FD, 300); b = d.textbbox((0, 0), t, font=f); q = Image.new('L', (b[2]-b[0], b[3]-b[1]), 0); ImageDraw.Draw(q).text((-b[0], -b[1]), t, font=f, fill=255); q = q.resize((w, h), Image.LANCZOS); im.paste(ink, (cx - w//2, cy - h//2), q)
    # rear: 1024 x 225
    a, b = canton, num; f = ImageFont.truetype(FD, 176); full = f'{a} \u00b7 {b}'.replace(' \u00b7 ', '\u00b7'); txt(512, 113, 700, 142, full)
    s = ch_shield(104); im.paste(s, (26, 52), s); s = bern_shield(104); im.paste(s, (W - 130, 52), s); d.rounded_rectangle((3, 3, W-4, 222), 16, outline=(70, 70, 70), width=3)
    # front: 844 x 225 at y 256
    txt(422, 256 + 113, 750, 150, full); d.rounded_rectangle((3, 259, 840, 478), 16, outline=(70, 70, 70), width=3)
    im.save(OUT + name + '.png'); g = np.asarray(im.convert('L')).astype(float)/255; normal(-gaussian_filter(g, 1.6), 2.2, False).save(OUT + name + '_n.png')
def fabric():
    n = 256; y, x = np.mgrid[0:n, 0:n]; h = .5 + .25*np.sin(x/n*2*np.pi*32)*np.cos(y/n*2*np.pi*32) + .15*np.sin((x+y)/n*2*np.pi*16); rng = np.random.default_rng(2); h += .25*gaussian_filter(rng.random((n, n)), 1, mode='wrap'); normal(h, 2.0).save(OUT + 'fabric_n.png')
    h = gaussian_filter(rng.random((n, n)), 2.0, mode='wrap'); h = (h - h.mean())/h.std(); c = np.clip(h, -1.2, .6); normal(c, .55).save(OUT + 'grain_n.png')
if __name__ == '__main__': tire(); plates(); fabric(); [plates(n, 'plate_' + k) for k, n in dict(hatch='418 063', sedan='77 514', suv='690 281', van='532 904', bus='839 117').items()]

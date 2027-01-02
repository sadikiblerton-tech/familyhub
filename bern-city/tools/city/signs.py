"""Sign atlas (own drawings after the Swiss signal ordinance): public/textures/signs.png and test-out/city/signs.json {name: [u, v, w, h]} (v from below)."""
import json, math, sys, os
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.abspath(os.path.dirname(__file__) + '/../..'); S = 2048; F = '/usr/share/fonts/opentype/inter/Inter-%s.otf'; K = 2
font = lambda s, w='Bold': ImageFont.truetype(F % w, int(s * K)); BLUE, RED, YEL, WHITE, BLACK, GREEN = (10, 78, 160, 255), (196, 22, 30, 255), (250, 196, 0, 255), (244, 244, 241, 255), (18, 18, 18, 255), (0, 122, 74, 255)
atlas = Image.new('RGBA', (S, S), (128, 128, 128, 0)); R = {}; cur = [2, 2, 0]
def cell(name, w, h, draw, bg=(0, 0, 0, 0)):
    if cur[0] + w + 2 > S: cur[0] = 2; cur[1] += cur[2] + 4; cur[2] = 0
    im = Image.new('RGBA', (w * K, h * K), bg); d = ImageDraw.Draw(im); draw(d, w * K, h * K, im); im = im.resize((w, h), Image.LANCZOS)
    a = im.getchannel('A').point(lambda v: 255 if v > 127 else 0); im.putalpha(a); atlas.paste(im, (cur[0], cur[1])); R[name] = [cur[0] / S, 1 - (cur[1] + h) / S, w / S, h / S]; cur[0] += w + 4; cur[2] = max(cur[2], h)
def ctext(d, x, y, t, f, c, anchor='mm'): d.text((x, y), t, font=f, fill=c, anchor=anchor)
def person(d, x, y, s, c, walk=True):
    d.ellipse([x - .09 * s, y - .5 * s, x + .09 * s, y - .32 * s], fill=c); w = int(.10 * s)
    for a, b in (((0, -.27), (0, .06)), ((0, .04), (.16, .25)), ((.16, .25), (.2, .48)), ((0, .04), (-.13, .27)), ((-.13, .27), (-.25, .44)), ((0, -.24), (.17, -.06)), ((.17, -.06), (.24, -.1)), ((0, -.24), (-.15, -.04)), ((-.15, -.04), (-.16, .08))): d.line([x + a[0] * s, y + a[1] * s, x + b[0] * s, y + b[1] * s], fill=c, width=w); d.ellipse([x + b[0] * s - w / 2, y + b[1] * s - w / 2, x + b[0] * s + w / 2, y + b[1] * s + w / 2], fill=c)
def rr(d, w, h, c, r=.06, o=0): d.rounded_rectangle([o, o, w - 1 - o, h - 1 - o], r * w, fill=c)
def crossing(d, w, h, im):
    rr(d, w, h, WHITE); rr(d, w, h, BLUE, .05, w * .015); d.polygon([(w * .5, h * .12), (w * .93, h * .86), (w * .07, h * .86)], fill=WHITE); person(d, w * .5, h * .575, h * .44, BLACK)
    for i in range(4): x = w * (.24 + i * .15); d.polygon([(x, h * .84), (x + w * .07, h * .84), (x + w * .085, h * .78), (x + w * .035, h * .78)], fill=BLACK)
cell('crossing', 128, 128, crossing)
def ring(d, w, h, inner=WHITE, c=RED, t=.13): d.ellipse([0, 0, w - 1, h - 1], fill=c); d.ellipse([w * t, h * t, w * (1 - t), h * (1 - t)], fill=inner)
def zone(n, end=False):
    def f(d, w, h, im):
        rr(d, w, h, (60, 60, 60, 255)); rr(d, w, h, WHITE, .05, w * .012); ctext(d, w / 2, h * .17, 'ZONE', font(25), BLACK); c = w / 2, h * .61; r = w * .38; d.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], fill=(130, 130, 130, 255) if end else RED); r *= .74; d.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], fill=WHITE); ctext(d, *c, str(n), font(42), (130, 130, 130, 255) if end else BLACK)
        if end:
            for k in range(-2, 3): d.line([w * .12 + k * 9, h * .94, w * .88 + k * 9, h * .3], fill=BLACK, width=3)
    return f
cell('zone30', 112, 144, zone(30)); cell('zone30end', 112, 144, zone(30, True)); cell('v50', 128, 128, lambda d, w, h, i: (ring(d, w, h), ctext(d, w / 2, h / 2, '50', font(60), BLACK)))
def tri(d, w, h, im): d.polygon([(0, 0), (w - 1, 0), (w / 2, h - 1)], fill=RED); d.polygon([(w * .16, h * .095), (w * .84, h * .095), (w / 2, h * .80)], fill=WHITE)
cell('yield', 128, 112, tri)
def stop(d, w, h, im): p = [(w / 2 + w * .5 * math.cos(math.radians(22.5 + 45 * i)) * 1.08, h / 2 + h * .5 * math.sin(math.radians(22.5 + 45 * i)) * 1.08) for i in range(8)]; d.polygon(p, fill=WHITE); d.polygon([(w / 2 + (x - w / 2) * .93, h / 2 + (y - h / 2) * .93) for x, y in p], fill=RED); ctext(d, w / 2, h / 2, 'STOP', font(38), WHITE)
cell('stop', 128, 128, stop); cell('noentry', 128, 128, lambda d, w, h, i: (d.ellipse([0, 0, w - 1, h - 1], fill=WHITE), d.ellipse([w * .025, h * .025, w * .975, h * .975], fill=RED), d.rectangle([w * .16, h * .41, w * .84, h * .59], fill=WHITE)))
cell('noparking', 128, 128, lambda d, w, h, i: (ring(d, w, h, BLUE, RED, .10), d.line([w * .17, h * .17, w * .83, h * .83], fill=RED, width=int(w * .1))))
cell('parking', 128, 128, lambda d, w, h, i: (rr(d, w, h, WHITE), rr(d, w, h, BLUE, .05, w * .015), ctext(d, w / 2, h * .5, 'P', font(92), WHITE)))
def disc(d, w, h, im): rr(d, w, h, WHITE); rr(d, w, h, BLUE, .05, w * .015); ctext(d, w / 2, h * .33, 'P', font(66), WHITE); d.rectangle([w * .24, h * .6, w * .76, h * .92], fill=WHITE); d.pieslice([w * .3, h * .63, w * .7, h * .63 + w * .4], 180, 360, fill=BLUE); ctext(d, w / 2, h * .865, '8–12', font(11), BLACK)
cell('blauezone', 112, 144, disc); cell('footpath', 128, 128, lambda d, w, h, i: (d.ellipse([0, 0, w - 1, h - 1], fill=WHITE), d.ellipse([w * .02, h * .02, w * .98, h * .98], fill=BLUE), person(d, w * .5, h * .52, h * .66, WHITE)))
def arrow(d, w, h, im): rr(d, w, h, WHITE, .04); rr(d, w, h, BLUE, .03, 3); d.polygon([(w * .1, h * .38), (w * .68, h * .38), (w * .68, h * .16), (w * .92, h * .5), (w * .68, h * .84), (w * .68, h * .62), (w * .1, h * .62)], fill=WHITE)
cell('oneway', 192, 64, arrow); cell('priority', 128, 128, lambda d, w, h, i: (d.polygon([(w / 2, 0), (w, h / 2), (w / 2, h), (0, h / 2)], fill=WHITE), d.polygon([(w / 2, h * .17), (w * .83, h / 2), (w / 2, h * .83), (w * .17, h / 2)], fill=YEL)))
cell('private', 160, 96, lambda d, w, h, i: (rr(d, w, h, WHITE, .03), [ctext(d, w / 2, h * y, t, font(s, 'SemiBold'), BLACK) for y, t, s in ((.2, 'Richterliches Verbot', 11), (.42, 'Unberechtigten ist das Parkieren', 7), (.55, 'auf diesem Areal untersagt.', 7), (.75, 'Busse bis CHF 2000.–', 9))]))
def stopflag(line, name, col):
    def f(d, w, h, im): rr(d, w, h, WHITE, .02); d.rectangle([0, 0, w, h * .22], fill=(40, 44, 50, 255)); ctext(d, w / 2, h * .11, 'H A L T', font(13), WHITE); ctext(d, w * .06, h * .36, name, font(20), BLACK, 'lm'); d.rounded_rectangle([w * .06, h * .52, w * .30, h * .9], 8, fill=col); ctext(d, w * .18, h * .71, line, font(26), WHITE); ctext(d, w * .36, h * .62, 'Richtung', font(10, 'Medium'), BLACK, 'lm'); ctext(d, w * .36, h * .8, 'Brünnen' if line == '8' else 'Bümpliz', font(15, 'SemiBold'), BLACK, 'lm')
    return f
cell('halt8', 224, 128, stopflag('8', 'Tscharnergut', (0, 120, 190, 255))); cell('halt27', 224, 128, stopflag('27', 'Fellerstrasse', (120, 60, 130, 255)))
def timetable(d, w, h, im):
    d.rectangle([0, 0, w, h], fill=WHITE); d.rectangle([0, 0, w, h * .07], fill=(0, 120, 190, 255)); ctext(d, w * .05, h * .035, '8  Tscharnergut – Bahnhof – Saali', font(11), WHITE, 'lm'); ctext(d, w * .05, h * .095, 'Montag bis Freitag', font(9), BLACK, 'lm')
    for i, hr in enumerate(range(5, 25)):
        y = h * (.125 + i * .0325); d.rectangle([0, y, w, y + h * .0325], fill=(232, 236, 240, 255) if i % 2 else WHITE); ctext(d, w * .09, y + h * .016, str(hr % 24), font(9), BLACK); st = 6 if 6 < hr < 20 else 10 if hr < 23 else 20
        for k, m in enumerate(range((hr * 3) % st, 60, st)): ctext(d, w * (.17 + k * .078), y + h * .016, f'{m:02d}', font(7.5, 'Medium'), BLACK)
    for i in range(9): y = h * (.81 + i * .019); d.ellipse([w * .06, y, w * .06 + 8, y + 8], fill=(0, 120, 190, 255)); ctext(d, w * .1, y + 5, ['Brünnen Westside', 'Holenacker', 'Tscharnergut', 'Bethlehem Kirche', 'Säge', 'Loryplatz', 'Inselspital', 'Hirschengraben', 'Bern Bahnhof'][i], font(6.5, 'Medium'), BLACK, 'lm')
cell('timetable', 256, 384, timetable)
def netmap(d, w, h, im):
    d.rectangle([0, 0, w, h], fill=(240, 242, 240, 255)); ctext(d, w * .05, h * .06, 'Liniennetz', font(14), BLACK, 'lm'); import random; q = random.Random(4)
    for c in ((0, 120, 190, 255), (200, 40, 40, 255), (230, 150, 0, 255), (0, 140, 90, 255), (120, 60, 130, 255), (90, 90, 90, 255)):
        x, y = w * q.random(), h * (.2 + .7 * q.random()); p = [(x, y)]
        for _ in range(6): dx, dy = q.choice([(1, 0), (1, 1), (0, 1), (1, -1)]); s = w * q.uniform(.08, .2); x, y = (x + dx * s) % w, min(h * .95, max(h * .15, y + dy * s)); p.append((x, y))
        d.line(p, fill=c, width=7, joint='curve'); [d.ellipse([a - 6, b - 6, a + 6, b + 6], fill=WHITE, outline=BLACK, width=2) for a, b in p]
cell('netmap', 256, 320, netmap)
def poster(c1, c2, t1, t2):
    def f(d, w, h, im):
        for y in range(h): k = y / h; d.line([0, y, w, y], fill=tuple(int(a + (b - a) * k) for a, b in zip(c1, c2)) + (255,))
        for i in range(7): d.polygon([(w * (i / 6 - .2), h * .8), (w * (i / 6), h * (.42 + .1 * (i % 3))), (w * (i / 6 + .25), h * .8)], fill=tuple(int(v * (.5 + .07 * i)) for v in c1) + (255,))
        ctext(d, w * .07, h * .1, t1, font(21), WHITE, 'lm'); ctext(d, w * .07, h * .9, t2, font(10, 'SemiBold'), WHITE, 'lm')
    return f
cell('poster0', 224, 320, poster((214, 92, 40), (240, 190, 90), 'Quartierfest', 'Samstag, 29. August, ab 14 Uhr')); cell('poster1', 224, 320, poster((20, 70, 110), (120, 180, 200), 'Hallenbad', 'Winterabo ab Oktober')); cell('poster2', 224, 320, poster((40, 90, 50), (170, 190, 90), 'Gartenmarkt', 'Setzlinge und Erde, Sa 9–13 Uhr'))
def bells(d, w, h, im):
    d.rectangle([0, 0, w, h], fill=(176, 178, 180, 255)); N = ['Meier', 'Krasniqi', 'Aebi', 'Fernandes', 'Sivakumar', 'Wyss', 'Rossi', 'Gerber', 'Yilmaz', 'Zbinden', 'Nguyen', 'Kunz', 'Bajrami', 'Stucki', 'Tesfay', 'Hofer', 'Lopes', 'Marti', 'Ademi', 'Burri', 'Roth', 'Silva', 'Lehmann', 'Perera']
    d.rectangle([w * .1, h * .03, w * .9, h * .12], fill=(50, 52, 54, 255))
    for k in range(24): c, r = k % 2, k // 2; x, y = w * (.06 + c * .47), h * (.16 + r * .068); d.rectangle([x, y, x + w * .3, y + h * .045], fill=WHITE, outline=(90, 90, 90, 255)); ctext(d, x + 5, y + h * .024, N[k], font(6, 'Medium'), BLACK, 'lm'); d.ellipse([x + w * .33, y + 2, x + w * .33 + h * .04, y + 2 + h * .04], fill=(70, 72, 74, 255))
cell('bells', 128, 320, bells)
def recyc(t, c): return lambda d, w, h, i: (d.rectangle([0, 0, w, h], fill=c), ctext(d, w / 2, h / 2, t, font(20), WHITE))
for k, t, c in (('glas', 'Altglas', (0, 110, 80, 255)), ('metall', 'Alu / Blech', (80, 90, 100, 255)), ('post', 'Briefe', (40, 40, 40, 255)), ('kehricht', 'Kehricht', (50, 60, 66, 255))): cell(k, 160, 48, recyc(t, c))
def info(d, w, h, im): d.rectangle([0, 0, w, h], fill=(238, 238, 232, 255)); d.rectangle([0, 0, w, h * .12], fill=(60, 70, 80, 255)); ctext(d, w * .04, h * .06, 'Tscharnergut  Orientierungsplan', font(13), WHITE, 'lm'); im.paste(Image.open(ROOT + '/public/world/ortho/context.jpg').resize((int(w * .92), int(h * .8))).point(lambda v: min(255, int(v * 1.25))).convert('RGBA'), (int(w * .04), int(h * .16)))
cell('info', 320, 288, info)
RD = json.load(open(ROOT + '/public/world/roads.json'))['roads']
for n in sorted({r['name'] for r in RD if r.get('name')}):
    cell('st:' + n, int(40 + 13.2 * len(n)), 40, lambda d, w, h, i: (rr(d, w, h, WHITE, .02), rr(d, w, h, (18, 52, 110, 255), .015, 3), ctext(d, w / 2, h * .5, n, ImageFont.truetype(F % 'SemiBold', int(min(23 * K, 23 * K * (w - 24) / max(1, font(23, 'SemiBold').getlength(n))))), WHITE)))
AC = json.load(open(ROOT + '/public/world/entrances.json')); E = AC if isinstance(AC, list) else AC.get('entrances', list(AC.values())[0]); nums = sorted({str(e['addr']).split()[-1] for e in E if e.get('addr')} | {str(b['addr']).split()[-1] for b in json.load(open(ROOT + '/public/world/buildings.json')) if b.get('addr')})
for n in nums: cell('no:' + n, 56, 42, lambda d, w, h, i: (rr(d, w, h, WHITE, .05), rr(d, w, h, (18, 52, 110, 255), .04, 3), ctext(d, w / 2, h * .5, n, font(26 if len(n) < 3 else 20), WHITE)))
SL_ = {'b212', 'b283', 'b382', 'b485', 'b211', 'b285', 'b383', 'b479'}; TW_ = {'b193', 'b252', 'b346', 'b432', 'b544'}
def entry(w1, no): return lambda d, w, h, i: ctext(d, w / 2, h * .54, f'{w1} {no}', font(27, 'SemiBold'), BLACK)
for b in json.load(open(ROOT + '/public/world/buildings.json')):  # house names on the canopy edge, black on the painted sheet
    if b['id'] in SL_ | TW_: no = str(b['addr']).split()[-1]; [cell(f'nr:{k} {no}', 192, 24, entry(k, no)) for k in (('Nord', 'Süd') if b['id'] in SL_ else ('Haus',))]
def board(t, c, f=WHITE, s=24): return lambda d, w, h, i: (d.rectangle([0, 0, w, h], fill=c), ctext(d, w / 2, h / 2, t, font(s), f))
for k, t, c, f in (('laden', 'Ladenzentrum', (58, 60, 62, 255), WHITE), ('kiosk', 'Kiosk', (232, 232, 226, 255), BLACK), ('apotheke', 'Apotheke', (0, 118, 74, 255), WHITE), ('coiffure', 'Coiffure', (92, 42, 74, 255), WHITE), ('baeck', 'Bäckerei', (150, 88, 40, 255), WHITE), ('resti', 'Restaurant', (30, 48, 92, 255), WHITE)): cell('sh:' + k, 224, 48, board(t, c, f))
def plate(t): return lambda d, w, h, i: (d.rectangle([0, 0, w, h], fill=(236, 236, 230, 255)), ctext(d, w / 2, h / 2, t, font(12, 'SemiBold'), BLACK))
for k, t in (('lift', 'Lift  1–8'), ('velo', 'Veloraum'), ('wasch', 'Waschküche'), ('garage', 'Einstellhalle'), ('hauswart', 'Hauswart')): cell('pl:' + k, 128, 32, plate(t))
assert cur[1] + cur[2] < S, cur
atlas.save(ROOT + '/public/textures/signs.png', optimize=True); os.makedirs(ROOT + '/test-out/city', exist_ok=True); json.dump(R, open(ROOT + '/test-out/city/signs.json', 'w')); print(len(R), cur, os.path.getsize(ROOT + '/public/textures/signs.png') // 1024, 'KB')

"""Car body field: smooth intersection of plan, side and section curves, parametrised per design."""
import numpy as np
from surf import *

class Body:
    """Attributes are splines / numbers; a design overrides what it needs."""
    R = .318; zf = 1.32; zr = -1.32                     # wheel radius, axle positions
    arch = .352                                          # wheel opening radius
    def __init__(s, **k):
        s.__dict__.update(DEFAULT); s.__dict__.update(k); s.yw = s.R
        for n, v in list(s.__dict__.items()):
            if n in SPL: setattr(s, n, spl(v))
    # --- components
    def side(s, ax, y, z):
        w = s.W(z); yc = s.yc(z); yl = s.yl(z)
        x = w - s.sh(z) * soft(y - yc, .005)                       # shoulder leans in above the character line
        x -= .055 * soft(yc - y, .05) + s.undercut(z) * bump(y - yc + .052, .034)    # light catcher under the line
        x -= s.scallop(z) * bump(y - yl, .085)                     # door scallop
        x += .010 * step(yl + .01, yl - .07, y) * step(-1.05, -.8, z) * step(1.05, .8, z)
        x -= .5 * soft(.235 - y, .02)                              # sill tuck
        for zw in (s.zf, s.zr):
            r = np.hypot(z - zw, y - s.yw); u = np.clip((r - s.arch) / s.flare_w, 0, 1)
            x += s.flare * (1 - u) ** 2 * (1 + 2 * u) * step(.95, .62, y)
        return x
    def nose(s, ax, y):
        u = ax / .9; return s.zn(y) - s.np1 * u ** 2 - s.np2 * u ** 6
    def tail(s, ax, y):
        u = ax / .9; return s.zt(y) - s.rb * step(s.rby + .018, s.rby - .018, y) + s.tp1 * u ** 2 + s.tp2 * u ** 6
    def deck(s, ax, z):
        u = ax / .78; h = s.hood_r(z)
        return s.yd(z) - s.crown(z) * u ** 2 + h * bump(ax - s.hood_x(z), .05)
    def lower(s, ax, y, z):
        f = (ax - s.side(ax, y, z)) * .97
        f = smax(f, (y - s.deck(ax, z)) * s.dn(z), s.kd(z))
        f = smax(f, (z - s.nose(ax, y)) * .95, s.kn(y)); f = smax(f, (s.tail(ax, y) - z) * .96, s.kt(y))
        return smax(f, s.y0(z) - y, .07)
    def upper(s, ax, y, z):
        h = y - s.ygb
        hs = np.maximum(h, s.hmin); f = (ax - (s.Bg(z) - s.tumble * hs - s.tcurve * hs * np.abs(hs))) * .9
        zw = s.zw0 - h * s.ws - s.wsc * h * np.abs(h) - s.wp * (ax / .7) ** 2
        top = y - (s.yr(z) - s.rc * (ax / .55) ** 2)
        top = smax(top, (z - zw) * s.wn, s.kw)
        zb = s.zb0 + h * s.bs + s.bsc * h * np.abs(h) + s.bp * (ax / .7) ** 2
        top = smax(top, (zb - z) * s.bn, s.kb)
        return smax(smax(f, top, s.kr), s.ubot - y, .02)
    def __call__(s, x, y, z):
        ax = np.abs(x); f = smin(s.lower(ax, y, z), s.upper(ax, y, z), s.ku)
        return s.extra(f, ax, y, z) if s.extra else f

SPL = 'W yc yl sh undercut scallop zn zt yd crown hood_r hood_x kd kn kt y0 Bg yr dn'.split()
DEFAULT = dict(
    W=[(-2.42, .838), (-1.9, .864), (-1.32, .876), (-.5, .878), (.4, .878), (1.0, .876), (1.5, .868), (1.9, .846), (2.3, .806)],
    yc=[(-2.4, .865), (-1.6, .850), (-.5, .815), (.6, .775), (1.5, .735), (2.3, .70)],
    sh=[(-2.4, .30), (-1.3, .36), (0, .34), (1.0, .34), (1.6, .22), (2.2, .12)],
    undercut=[(-2.4, .002), (-1.8, .006), (-.8, .008), (.6, .007), (1.3, .003), (2.2, 0)],
    yl=[(-2, .50), (-1, .46), (0, .425), (1, .40), (2, .39)],
    scallop=[(-2.0, 0), (-1.5, .004), (-.8, .018), (0, .022), (.7, .018), (1.1, .006), (2, 0)],
    flare=.016, flare_w=.15,
    zn=[(.12, 2.15), (.20, 2.215), (.32, 2.25), (.46, 2.258), (.56, 2.245), (.66, 2.215), (.74, 2.165), (.80, 2.10), (1.0, 1.85)], np1=.10, np2=.20,
    zt=[(.15, -2.27), (.30, -2.36), (.46, -2.395), (.60, -2.385), (.75, -2.365), (.95, -2.345), (1.1, -2.30)], tp1=.05, tp2=.13,
    yd=[(-2.4, 1.03), (-1.6, 1.015), (-.8, .995), (0, .985), (.6, .99), (.95, .992), (1.3, .957), (1.7, .885), (2.0, .815), (2.25, .735)],
    crown=[(-2.4, .05), (0, .055), (.9, .06), (1.3, .055), (1.8, .045), (2.2, .03)],
    hood_r=[(.5, .0), (1.0, .010), (1.5, .012), (2.0, .008), (2.3, 0)], hood_x=[(.9, .60), (1.5, .56), (2.1, .50)],
    dn=[(-2.4, 1), (.9, 1), (1.3, .98), (2.2, .93)],
    kd=[(-2.4, .07), (-1, .05), (.5, .05), (1.1, .09), (1.7, .13), (2.2, .10)], kn=[(.2, .16), (.5, .12), (.75, .07), (1, .06)], kt=[(.2, .16), (.5, .14), (.8, .10), (1.0, .08)],
    y0=[(-2.4, .24), (-1.9, .18), (1.9, .165), (2.3, .19)],
    ygb=.965, Bg=[(-2.4, .705), (-2.0, .745), (-1.3, .785), (-.4, .805), (.3, .80), (.9, .775), (1.3, .75)], tumble=.36, tcurve=.22,
    zw0=1.03, ws=1.56, wsc=.35, wn=.50, wp=.19, kw=.10,
    zb0=-2.335, bs=.42, bsc=.35, bn=.88, bp=.05, kb=.05,
    yr=[(-2.4, 1.355), (-2.0, 1.392), (-1.4, 1.43), (-.7, 1.455), (-.2, 1.46), (.3, 1.445), (.8, 1.40)], rc=.035, kr=.15, ku=.035, extra=None, rb=0., rby=.57, ubot=.86, hmin=-9.,
)

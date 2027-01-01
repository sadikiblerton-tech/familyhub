"""glTF material table (names fixed by docs/ARCHITECTURE.md)."""
def M(c, m=0., r=.5, a=1., em=None, cc=None, ccr=.03, blend=False, ds=False, bt=None, nt=None, ort=None, nscale=1.):
    d = dict(pbrMetallicRoughness=dict(baseColorFactor=[*c, a], metallicFactor=m, roughnessFactor=r))
    if em: d['emissiveFactor'] = list(em)
    if cc is not None: d['extensions'] = dict(KHR_materials_clearcoat=dict(clearcoatFactor=cc, clearcoatRoughnessFactor=ccr))
    if blend: d['alphaMode'] = 'BLEND'
    if ds: d['doubleSided'] = True
    if bt: d['pbrMetallicRoughness']['baseColorTexture'] = dict(index=bt)
    if ort: d['pbrMetallicRoughness']['metallicRoughnessTexture'] = dict(index=ort)
    if nt: d['normalTexture'] = dict(index=nt, scale=nscale)
    return d
PAINT = (.028, .105, .21)
def table(paint=PAINT):
    return dict(
        paint=M(paint, .55, .38, cc=1.),
        jamb=M(tuple(c*.25 for c in paint), 0, .6),
        glass=M((.05, .065, .06), 0, .02, .34, blend=True), glass_dark=M((.006, .007, .008), 0, .02, .82, blend=True),
        lens=M((.9, .93, .95), 0, .02, .12, blend=True), lens_red=M((.35, .004, .006), 0, .03, .62, blend=True),
        chrome=M((.82, .83, .85), 1, .09), satin=M((.55, .56, .58), 1, .28), black_gloss=dict(M((.005, .005, .006), 0, .10), extensions=dict(KHR_materials_specular=dict(specularFactor=.55))),
        black_trim=M((.018, .018, .019), 0, .55), rubber=M((.012, .012, .012), 0, .85), dark=M((.006, .006, .007), 0, .9),
        reflector=M((.75, .76, .78), 1, .12), tire=M((.022, .022, .023), 0, .88), rim=M((.50, .51, .53), 1, .27, cc=.6), rim_dark=M((.03, .031, .033), .6, .32, cc=.6),
        disc=M((.42, .42, .43), 1, .32), caliper=M((.10, .10, .105), .4, .45),
        light_head=M((.95, .97, 1), 0, .2, em=(.25, .27, .3)), light_drl=M((.95, .97, 1), 0, .25, em=(.5, .53, .58)), light_tail=M((.5, .01, .01), 0, .25, em=(.3, .004, .004)),
        light_brake=M((.45, .01, .01), 0, .2, em=(.02, 0, 0)), light_blink_l=M((.75, .30, .04), 0, .25), light_blink_r=M((.75, .30, .04), 0, .25), light_reflex=M((.4, .01, .01), 0, .15), light_reverse=M((.85, .86, .88), 0, .2),
        interior_dash=M((.040, .041, .044), 0, .72), interior_soft=M((.14, .137, .13), 0, .82), interior_fabric=M((.17, .17, .172), 0, .95, nt='fabric_n'), interior_leather=M((.060, .059, .060), 0, .52),
        interior_light=M((.56, .55, .52), 0, .92), interior_carpet=M((.045, .045, .047), 0, 1.), interior_metal=M((.55, .56, .58), 1, .3), interior_ambient=M((.1, .3, .4), 0, .4, em=(.02, .09, .12)),
        interior_led=M((.9, .88, .82), 0, .4), seam=M((.30, .31, .33), 0, .8), belt=M((.02, .02, .022), 0, .75), screen=M((.004, .005, .007), 0, .12, em=(.0, .0, .0)), plate=M((.85, .85, .84), 0, .35), mirror=M((.9, .9, .92), 1, .02),
    )

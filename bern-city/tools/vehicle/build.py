"""python build.py <design,..> [draft] [ext] [prof]  ->  test-out/vehicle/<design>_raw.glb"""
import os, sys, time; from designs import DESIGNS; from car import Car
OUT = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../..') + '/test-out/vehicle/'; A = sys.argv[2:]
def one(n):
    t = time.time(); D = DESIGNS[n]()
    if 'ext' in A: D['interior'] = False
    if 'draft' in A: D['h'] = .022; D['iq'] = .5
    g = Car(D).build(); g.save(OUT + n + '_raw.glb'); print(n, g.tris(), 'tris raw', round(time.time() - t, 1), 's')
for n in sys.argv[1].split(','):
    if 'prof' in A: import cProfile, pstats; p = cProfile.Profile(); p.runcall(one, n); pstats.Stats(p).sort_stats('tottime').print_stats(14)
    else: one(n)

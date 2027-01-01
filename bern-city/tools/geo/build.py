#!/usr/bin/env python3
"""Rebuilds public/world/ from raw/.   python tools/geo/build.py [--fetch] [stage ...]
Without arguments every offline stage runs in order (about 5 min on 4 cores). Stages can be given by name to keep each call short.
--fetch additionally downloads the far terrain, the registers and the northern LiDAR tiles (data.geo.admin.ch); tools/fetch_raw.py must have run."""
import subprocess, sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
FETCH = ['fetch_far', 'fetch_registers', 'fetch_las_north']
STAGES = ['lidar', 'buildings', 'terrain', 'segment', 'network', 'parking', 'foot', 'landcover', 'trees', 'ortho', 'furniture', 'merge']
def merge():
    from common import load, save, TMP, OUT, E0, N0, H0, CORE, CTX
    import json, glob
    T = lambda n: json.load(open(TMP + n)); r = T('roads_part.json'); f = T('foot.json'); r['foot'], r['parking'], r['kerbs'] = f['foot'], T('parking.json'), T('kerbs.json'); save('roads.json', r); save('entrances.json', f['entrances'])
    by = {}; [by.setdefault(e['building'], []).append(e['id']) for e in f['entrances']]; B = load('buildings.json')
    for b in B: b.pop('entrances', None); b.update({'entrances': by[b['id']]} if b['id'] in by else {})
    save('buildings.json', B); tm = T('terrain_meta.json'); om = T('ortho_meta.json'); box = lambda c: dict(zip(('x0', 'z0', 'x1', 'z1'), c)); 
    M = {'origin': {'E': E0, 'N': N0, 'H': H0}, 'crs': 'EPSG:2056 / LN02', 'core': box(CORE), 'context': box(CTX), **tm, 'ortho': [o for o in om if o['role'] != 'lowfreq'], 'orthoLowfreq': next(o for o in om if o['role'] == 'lowfreq'), 'groundmask': {'file': 'groundmask.png', **box(CTX), 'mpp': .25, 'classes': ['none', 'asphalt', 'sidewalk', 'cobble', 'grass', 'gravel', 'concrete', 'water', 'bed', 'playground', 'sport', 'rail']},
         'files': {k: k + ('.glb' if k == 'building_shells' else '.json') for k in ('buildings', 'building_shells', 'roads', 'landcover', 'trees', 'entrances', 'furniture')},
         'sources': SOURCES, 'attribution': '© swisstopo · © BAV · © OpenStreetMap-Mitwirkende (ODbL)'}
    save('manifest.json', M); print('public/world total MB', round(sum(os.path.getsize(p) for p in glob.glob(OUT + '**', recursive=True) if os.path.isfile(p)) / 1e6, 1))
def _s(n, v, d, u, l='OGD swisstopo (freie Nutzung mit Quellenangabe © swisstopo)'): return {'name': n, 'version': v, 'date': d, 'licence': l, 'url': u}
_C = 'https://data.geo.admin.ch/ch.swisstopo.'
SOURCES = [_s('swissALTI3D 0.5 m', '2025', '2025-08-27', _C + 'swissalti3d'), _s('swissALTI3D 2 m (Fernbereich, auf 20 m reduziert)', '2025 / 2021', '2025', _C + 'swissalti3d'), _s('swissSURFACE3D Punktwolke', '2023', '2024-04-29', _C + 'swisssurface3d'), _s('swissSURFACE3D Raster 0.5 m', '2023', '2024-05-27', _C + 'swisssurface3d-raster'),
    _s('swissBUILDINGS3D 3.0 Beta', 'Objektstand siehe docs/GEODATA_SOURCES.md', '2021', _C + 'swissbuildings3d_3_0'), _s('SWISSIMAGE 10 cm', '2024', '2024-12-12', _C + 'swissimage-dop10'), _s('Amtliches Verzeichnis der Gebaeudeadressen', 'Tagesstand', '2027-01-01', 'https://data.geo.admin.ch/ch.swisstopo.amtliches-gebaeudeadressverzeichnis'),
    _s('Haltestellen des oeffentlichen Verkehrs (BAV)', 'Tagesstand', '2026-12-27', 'https://data.geo.admin.ch/ch.bav.haltestellen-oev', 'OGD BAV (freie Nutzung mit Quellenangabe © BAV)'), _s('OpenStreetMap', 'API-Auszug', '2027-01-01', 'https://www.openstreetmap.org/copyright', 'ODbL 1.0 (© OpenStreetMap-Mitwirkende)')]
def main():
    a = sys.argv[1:]; todo = (FETCH if '--fetch' in a else []) + ([s for s in a if not s.startswith('-')] or STAGES); bad = [s for s in todo if s not in STAGES + FETCH]
    if bad: sys.exit('unknown stage ' + ', '.join(bad) + '; known: ' + ', '.join(FETCH + STAGES))
    for s in todo:
        t = time.time(); print('==', s, flush=True)
        if s == 'merge': merge()
        else:
            sh = os.path.exists(f'{HERE}/{s}.sh'); c = subprocess.run(['bash', f'{HERE}/{s}.sh'] if sh else [sys.executable, f'{HERE}/{s}.py'], cwd=HERE)
            if c.returncode: sys.exit(f'stage {s} failed ({c.returncode})')
        print(f'-- {s} {time.time() - t:.0f} s', flush=True)
if __name__ == '__main__': main()

"""Official building-address directory (swisstopo/GWR, EGID -> address) and public transport stops (BAV), clipped to the quarter.
Writes raw/addresses.json and raw/stops_bav.json; national zip files are streamed to a temp file and removed."""
import csv, io, json, os, tempfile, urllib.request, zipfile
B = 'https://data.geo.admin.ch/'; R = os.path.dirname(os.path.abspath(__file__)) + '/../../raw/'
BOX = (2595450, 1199100, 2596650, 1200200)
def rows(u, delim=';'):
    with tempfile.NamedTemporaryFile(suffix='.zip') as t:
        r = urllib.request.urlopen(B + u, timeout=60); print(u, r.headers.get('Last-Modified'))
        while (b := r.read(1 << 20)): t.write(b)
        t.flush(); z = zipfile.ZipFile(t.name); mod = r.headers.get('Last-Modified')
        for n in z.namelist():
            if n.lower().endswith('.csv'):
                for d in csv.DictReader(io.TextIOWrapper(z.open(n), 'utf-8-sig'), delimiter=delim): yield n, mod, d
def clip(u, out, delim=';'):
    o, hdr, mod = [], None, None
    for n, mod, d in rows(u, delim):
        if hdr is None: hdr = list(d); print(hdr)
        k = {k.lower(): v for k, v in d.items() if k}
        e = k.get('adr_easting') or k.get('e') or k.get('koord_e') or k.get('e_koord'); m = k.get('adr_northing') or k.get('n') or k.get('koord_n') or k.get('n_koord')
        try: e, m = float(e), float(m)
        except (TypeError, ValueError): continue
        if BOX[0] < e < BOX[2] and BOX[1] < m < BOX[3]: o.append({**d, '_e': e, '_n': m})
    json.dump({'modified': mod, 'rows': o}, open(R + out, 'w'), ensure_ascii=False); print(out, len(o), o[:1])
clip('ch.swisstopo.amtliches-gebaeudeadressverzeichnis/amtliches-gebaeudeadressverzeichnis_ch/amtliches-gebaeudeadressverzeichnis_ch_2056.csv.zip', 'addresses.json')
clip('ch.bav.haltestellen-oev/haltestellen-oev/haltestellen-oev_2056_de.csv.zip', 'stops_bav.json', ',')

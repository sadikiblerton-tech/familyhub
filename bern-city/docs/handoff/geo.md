# Übergabe geo (Weltdaten)

Alles liegt in `public/world/`, erzeugt aus `raw/` mit `tools/geo/build.py`. Koordinaten nach Vertrag: x Ost, y Höhe minus 550, z Süd, Meter. Richtung `heading`: vorwärts = (sin h, 0, cos h).

## Dateien

| Datei | Inhalt |
|---|---|
| `manifest.json` | nach Vertrag; zusätzlich `terrainLo`, `orthoLowfreq`, `groundmask` (mit `classes`), `files`, `attribution` |
| `terrain.bin` | 1 m, 1101 × 1001, ganzer Kontext; `terrain_lo.bin` 5 m; `far.bin` 20 m, 1000 × 1000 |
| `buildings.json` | 800 Gebäude. Zusätzlich `yg` (Median Boden), `y1` (höchster Boden), `area`, `name`, `levelsSrc` (`osm` oder `est`), `open` (Vordach, begehbar), `entrances` (ids) |
| `building_shells.glb` | 46 000 Dreiecke, Knoten `<id>` mit `<id>_wall` und `<id>_roof`, Materialien `wall`, `roof` |
| `roads.json` | nach Vertrag, Zusätze unten |
| `entrances.json` | `{id, building, x, y, z, heading (nach aussen), kind, src: osm/gwr/shape, addr, node (Index in foot.nodes)}` |
| `landcover.json` | `{kind, sub, ring, holes}`, disjunkt. `sub`: road, service, yard, path, parking, apron, platform, wood, shrub, tram, train … |
| `groundmask.png` | dieselben Klassen als Raster 0.25 m, Palettenindex = `manifest.groundmask.classes` |
| `trees.json` | nach Vertrag, dazu `wood` (im Wald), `src`, `genus` |
| `furniture.json` | `points` (Lampen, Bänke, Hydranten, Briefkästen …) und `lines` (Hecken, Zäune, Mauern mit `h`) |
| `ortho/core_<Spalte>_<Zeile>.jpg` | 20 Kacheln 100 m, 1024 px; `context.jpg` 0.5 m; `lowfreq.jpg` 0.5 m ohne Schatten, Autos, Kronen und Dächer |

Zusätze in `roads.json`:
- `lanes`: `entry`/`exit` (Kartenrand, Autobahnportal), `junction`, `turn`, `yield` (none, giveway, right, signal), `signalS` (Haltelinie, Meter ab Spurbeginn), `cross` `[{id, s}]`, `rail` `[{tram, s, ts}]`, `conflicts`, `narrow` (beide Richtungen teilen sich den Platz).
- `signals.type`: `signal` oder `tram_priority`; `heading` = Blickrichtung der Lampe.
- `foot.edges`: path, sidewalk, crossing, steps, shared, bridge, entrance. `crossing` enthält auch Querungen ohne Streifen; markierte Streifen stehen in `crossings`.
- `rails`, `levelCrossings`, `bridges`, `kerbs` `[{h, pts}]` (0.10 normal, 0.03 Einfahrt, 0.02 Übergang).

## Hinweise zur Nutzung

- Fahrbahnen enden an der Gebäudewand. Die übrigen Beläge reichen 0.2 m unter die Wand, damit keine Fugen sichtbar werden.
- Verkehr: Fahrzeuge an `exit` entfernen und an `entry` neu einsetzen. Ohne das ist das Netz nicht durchgehend verbunden, weil die Karte am Rand abschneidet.
- Auf `narrow`-Spuren muss die Simulation den Gegenverkehr regeln.
- Hochhäuser kippen im Luftbild, die Umrisse sind richtig. Unter Gebäuden und für Detailmaterial `lowfreq.jpg` nehmen.

## Neu bauen und prüfen

```
source /home/user/venv-bern/bin/activate
python tools/geo/build.py                # alles ausser Download
python tools/geo/build.py landcover merge  # einzelne Stufen
python tools/geo/validate.py --png       # Zahlen und test-out/geo/validate_{all,core}.jpg
```

Frisch ab Download: zuerst `tools/fetch_raw.py` (ortho, orthowide, dtm, dsm, las, osm) und die swissBUILDINGS3D-Ausschnitte mit `tools/ogr_clip.py`, dann `build.py --fetch`. `fetch_raw.py dtmfar` ist durch `fetch_far.py` ersetzt. Der Ausschnitt aus swissBUILDINGS3D ist nicht automatisiert.

## Geprüft

Voller Neubau aus `raw/` (alle Stufen) fehlerfrei durchgelaufen. Danach wurde nur `landcover.py` noch angepasst (kartierte Wege durchgehend gezeichnet) und mit `ortho` und `merge` neu gerechnet. Stand danach, `validate.py`:

```
PASS files named in the manifest exist: all
PASS ortho total < 12 MB: 5.48
PASS terrain.bin vs raw swissALTI3D, off buildings: RMS < 0.15 m: {'rms': 0.04, 'median': 0.008, 'p95': 0.053, 'max': 1.724}
INFO terrain.bin minus LiDAR 2023 ground returns (independent survey): {'bias': 0.005, 'rms': 0.082, 'p95': 0.085}
PASS far.bin finite and plausible: (440.0, 986.6)
INFO far vs near terrain at shared points, abs m: {'median': 0.156, 'p95': 1.533, 'max': 6.641}
PASS building rings clockwise, valid, unique ids: 800
INFO building y0 minus lowest terrain on the outline: {'median': 0.079, 'p95': 1.4, 'max': 3.809}
INFO overlapping building pairs > 0.5 m2: (8, [12.2, 44.8, 169.2, 171.0, 347.6])
PASS outline offset against OSM: median centroid distance < 0.5 m: {'n': 288, 'shift_x': 0.007, 'shift_z': 0.002, 'median': 0.038, 'p95': 0.759, 'max': 2.508, 'edge_median': 0.012, 'iou_median': 0.99}
PASS outline offset against LiDAR building points: best shift <= 0.5 m: {'best_shift': (0.0, 0.0), 'mismatch': 0.1418, 'mismatch_unshifted': 0.1418}
PASS no lane line enters a building: 0 of 2072 lanes (17604 nodes) []
PASS every successor exists and starts where the lane ends (< 0.3 m): 2592
INFO lanes: largest strongly connected share inside the map alone: 0.697
PASS lanes strongly connected when map exits re-enter: 0.9966
PASS dead lanes (no successor, not a map exit): 0
INFO core lanes in that component: 424 of 424
INFO lane height minus terrain.bin: {'median': 0.003, 'p95': 0.01, 'max': 0.217}
PASS right-hand traffic (road axis lies left of the lane): 616 of 616
PASS carriageway polygons overlap solid buildings: 0 m2: 0.0
PASS a 1.8 m wide car on every lane clears all buildings: 0 []
INFO open canopies above a carriageway (drive-through, intended): ['b064', 'b065', 'b189', 'b223', 'b256', 'b281', 'b309', 'b494', 'b634']
PASS no foot node inside a building: 0 of 7876
PASS no foot edge crosses a building (> 5 cm): 0 of 8333
PASS foot network connected: [7876]
INFO metres of foot edges on main carriageways by kind: {'shared': 2413.2, 'path': 6.2, 'bridge': 8.3, 'crossing': 719.6, 'sidewalk': 33.9, 'entrance': 21.2}
INFO entrances linked to the foot net: 700 of 759
INFO core housing and school buildings without entrance: []
PASS landcover disjoint (double area < 0.1 %): 0.6 m2, invalid rings 0
PASS landcover has no gaps outside buildings (< 0.3 %): 24.4 m2 of 927575
INFO landcover area inside solid buildings: 3.9
INFO landcover agreement with OSM areas: {'grass': 0.975, 'asphalt': 0.958}
PASS no trunk in a building or on a main carriageway: 0 / 0 of 4490
PASS no parking bay inside a building: 0 of 1202
INFO overlapping bay pairs > 1.5 m2: 3
INFO counts: {'rails': 29, 'levelCrossings': 2, 'roads': 418, 'lanes': 2072, 'tram': 4, 'stops': 20, 'crossings': 82, 'signals': 9, 'bridges': 11, 'parking': 1202, 'kerbs': 605}
RESULT all hard checks passed
```

Dazu Überlagerungen mit dem Luftbild von Auge geprüft (Strassen, Wege, Parkfelder, Bäume, Beläge, Farbkarte). Im Spiel selbst wurden die Dateien von geo nicht geladen.

## Was fehlt oder ungenau ist

- Hofwege, die in OSM fehlen, sind im Belag meist sichtbar, aber nicht im Fussnetz. Unterführungen (28 OSM-Wege) fehlen im Fussnetz.
- 59 von 759 Eingängen sind nicht ans Fussnetz angeschlossen. 35 Eingänge sind aus der Gebäudeform geschätzt, 445 aus Adresspunkten auf die Fassade gelegt.
- 116 von 418 Strassenstücken haben eine Standardbreite, weil im LiDAR kein Randstein messbar war (v. a. Erschliessungswege).
- Die Abbiegespuren folgen der Geometrie und den OSM-Verboten; Pfeile auf dem Belag wurden nicht ausgewertet. Vortritt ist aus Strassenklasse und OSM abgeleitet.
- Signale nur dort, wo OSM sie führt (9). Phasenpläne gibt es keine.
- Parkfelder (1202) aus Linien und parkierten Autos erkannt: einzelne fehlen oder sind falsch gedreht, 3 Paare überlappen. `occupied` ist der Stand des Flugs.
- Kartierte Wege ohne Belagsangabe sind als Asphalt geführt, auch wenn sie im Bild aus Platten bestehen (z. B. das Oval in der Wiese bei x −120, z −90).
- Kleinflächen unter Bäumen (Beete, Asphaltinseln) sind unsicher, Konturen dort rund statt kantig.
- Baumart: nur wo OSM sie nennt, sonst aus Form und Farbe geschätzt. Im Wald sind Kronen zusammengefasst, tiefe Büsche unter 2.4 m fehlen. Baumstand 2023, Luftbild 2024.
- Stockwerkzahl ohne OSM-Angabe aus der Höhe geschätzt (`levelsSrc: est`).
- 8 Gebäudepaare überlappen sich in swissBUILDINGS3D selbst (bis 348 m², grösster Fall b333/b352 am Südrand des Kerns); unverändert übernommen.
- Balkone, Laubengänge und Vorbauten sind in Umriss und Hülle nicht gesondert erfasst.
- Möblierung ist so lückenhaft wie OSM (z. B. nur 10 Abfallkübel, 2 Fahrleitungsmasten erkannt). Die Masten entlang der Linie 8 muss city selbst setzen.
- `lowfreq.jpg` enthält schwache bläuliche Flecken auf Parkplätzen und in Gewerbehöfen, wo Autos nicht erkannt wurden. Wald ist fleckig braun (Aufnahme vor dem Laubaustrieb).

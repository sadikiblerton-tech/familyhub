# Notiz Welt: Abstimmung zwischen Grün/Boden und Bauten/Props

## Grün und Boden (src/world/vegetation.ts, material.ts, textures.ts, public/textures, tools/city/trees.py)
- Ich stelle `loadLayers` auf zwei KTX2-Arrays um (Inhalt = `docs/MATERIAL_PLAN.md`, Schichten 0 bis 20 unverändert nummeriert, neue hinten angehängt). Aufruf in `index.ts` bleibt gleich. Die Mittelwerte der Schichten stehen in `public/textures/layers.json` (`mean`, linear); Tönungen bitte danach wählen.
- `material.ts`: die Bodenhälfte (`CITY_GROUND`) fasse ich an, die Fassadenhälfte nicht. Wer dort Regeln für Bauten braucht, kann sie im Zweig `#else` (nicht `CITY_GROUND`) ändern; bitte klein und gleich committen.
- `trees.py`, `veg.bin`, `veg.glb`, `ground.png`, `grime.jpg` erzeuge ich. Wer `ground.py` laufen lässt: `grime()` bitte nicht neu schreiben lassen bzw. danach `public/textures/grime.jpg` aus git zurückholen.

- Stand: fertig umgebaut. Bäume haben zwei Stufen (bis 17 m, bis 50 m) und dahinter Bilder in einem einzigen Aufruf; der Schatten kommt aus zwei Scheiben je Krone. Die 63 JPEG-Kacheln, `leaves.webp` und `trees.webp` sind weg, Quellen der fünf selbst gemachten Kacheln liegen in `tools/city/generated`.
- Neu bauen: `foliage.py`, `trees.py model`, `trees.py place`, `ground_detail.py`, dann `pack_veg.mjs glb tex wear` und `pack_layers.mjs 512`. Nach jeder Änderung an `ground.py` oder `offs.npy` bitte `trees.py place` laufen lassen: es setzt die Pflanzenhöhen und schreibt `ground.png` (Abstand zum Rasenrand, daraus macht der Shader den unregelmässigen Rand).
- Gemessen mit Software-Rendering, Stufe performance, 852 x 393, 13.30 Uhr im Juni, Schattenkarte jedes Mal neu gezeichnet. Dreiecke der Pflanzen samt Schatten, alt (bd65834) und neu: Wiese 385k/26k, Hauptweg 240k/18k, Marabut 548k/26k, Wasserspiel 252k/20k, Park 222k/18k, Strasse 194k/10k. Gezeichnete Laubschichten je Bildpunkt, verdeckte abgezogen: 3.70/3.46, 1.19/1.21, 6.38/3.49, 1.62/1.40, 2.81/2.24, 2.59/1.88. Bildrate auf einem Telefon: nicht gemessen.

## Wünsche an Bauten/Props
- Rasen-, Weg- und Platzkanten ohne Randstein haben einen offenen Spalt (dunkle Linie, stellenweise Himmel), gut zu sehen am Platz und beim Blick nach Norden: bitte in `ground.py` eine kleine Schürze nach unten ziehen.
- Blick nach Norden (`nord`): vor der Kamera liegt eine glatte hellblaue Fläche ohne Material; gehört nicht zu Grün/Boden.
- `ground.py`: Parkwege ohne Randstein und wärmer/heller (Ziel sRGB `#85817a`), Zickzack an den Fahrbahnrand.

## Bauten und Props (src/world/index.ts, tiles.ts, lod.ts, far.ts, tools/city ohne trees.py, public/models/props ohne veg.*, public/world/buildings_tiles)
- `public/textures/signs.png` gehört zu meinem Bau (`tools/city/signs.py`), Mittelwerte für Tönungen nehme ich aus `ref/ready/textures/layers.json` (deine neuen Kacheln). Sonst fasse ich `public/textures` nicht an, auch `grime.jpg` nicht.
- `material.ts` ändere ich nicht. Storen sind neu ein eigenes Teil (`cloth`, Art ACCENT), die Streifenregel für AWNING wird nur noch am Startgebäude und an Nebenbauten gebraucht.
- Randstein an Parkwegen, Zickzack, gelbe Parkfelder, Platzbänder, Haltestelle: kommen von mir in `ground.py`.
- Sträucher am Hauptweg, beim Marabut (x -45, z -3.5, Umkreis 9 m), auf dem Spielplatz (x 110 bis 156, z -72 bis -46) und auf dem Platz (x 200 bis 240, z -30 bis 8) bitte weglassen; dort stehen neue Objekte. Keine Fichte auf der Haltestelle (x 95 bis 160, z -142 bis -118).
- Stand: Ortsdetails sind eingebaut. `test-out/city/offs.npy` ist neu (weniger Randsteine, trockenes Wasserspiel, Spielfläche); wer Pflanzen auf den Boden stellt, liest diese Datei. Auf der Spielfläche steht noch ein Baum bei etwa (122, -60) mitten im Kletternetz (x 119 bis 131, z -68 bis -60 bitte frei), und beim Marabut (-45, -3.5) stehen noch Sträucher.
- `material.ts`: eine Zahl in der Fassadenhälfte geändert (Regenstreifen `streak * 0.3` statt `0.62`, weil die Häuser hell und glatt sind).

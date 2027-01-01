# Übergabe: city (Architektur, Umgebung, Vegetation)

## Was es gibt
| Bereich | Dateien | Inhalt |
|---|---|---|
| Bau | `tools/city/*.py`, `pack.mjs`, `build.sh` | erzeugt alles unten aus `public/world/*` und `raw/*`; Zwischenstände in `test-out/city/` |
| Kacheln | `public/world/buildings_tiles/tile_i_j.glb` (20 Stück, 18 MB) | Boden, Randsteine, Markierungen, Gleise, Einzelteile der Gebäude; Boden zusätzlich als `groundlow_*` |
| Bausteine | `public/models/props/modules.glb`, `instances.{bin,json}` | 121 Modelle (Fassadenfelder, Möbel, Schilder) und ihre Standorte |
| Vegetation | `veg.{glb,bin,json}` | 6 Baumarten mit 3 Stufen, Sträucher, Hecken |
| Ferne | `far.glb`, `textures/alps*.png` | Hügel bis 10 km, erfundene einfache Häuser 0.55–2.6 km, Alpenpanorama |
| Kollision | `physics.json`, `tiles.json` | Wände, Decks, Eingänge (`access`) |
| Texturen | `public/textures/<name>_{albedo,normal,orm}.jpg`, `layers.json` | alle selbst erzeugt. Ersatz durch Scans: gleicher Name, gleiche Kantenlänge, ORM = Verdeckung/Rauheit/Metall |

`public/world/buildings*.glb` als Einzeldatei gibt es nicht; die Kacheln ersetzen sie.

## API (`ctx.get('world')`, Klasse `World` in `src/world/index.ts`)
```ts
height(x, z): number                 // Oberfläche der Karte
ground(x, z): number                 // dazu erhöhte Trottoirs; zum Abstellen von Figuren
setSignal(index, 'off'|'red'|'amber'|'green')  // index = Reihenfolge von signals in roads.json (heute 9 von 9)
access: { x, y, z, heading, building, addr, kind }[]  // Hauseingänge; kind 'interior' = Vorbau d307 des Startgebäudes
site                                 // Inhalt von public/models/interior/site.json
tiles.ready(p, r)                    // Kacheln im Umkreis r geladen?
```
Oberflächen für Schrittgeräusche liegen auf den Boden-Collidern (`physics.setSurface`). Nasse Materialien sind mit `env.registerWet` angemeldet.
Wettername für bedeckt ist `cloudy`. `?w=overcast` gibt es nicht; die Seite bricht damit beim Start ab.

## Startgebäude b485
Umgesetzt nach `00-ENTSCHEID-b485.md`. Masse kommen beim Bau aus `public/models/interior/site.json`; ändert sich die Datei, `buildings.py`, `ground.py`, `props.py`, `trees.py place`, `export.py`, `pack.mjs` neu laufen lassen.
Wände und Collider haben genau die `openings`. Hinter den Fenstern steht 33 cm innen eine Blende mit aufgemaltem Raum, nur von aussen sichtbar. Das `terrainHole` fehlt im Boden (Sicht und Kollision), `apron` ist Asphalt, die alte Rampe und `props/site.json` sind weg.

## Geprüft (Headless, Software-Rendering)
Zahlen: Qualität `performance`, bedeckt, 960x540, nur `world`, nach dem letzten Umbau.

| Ort | sichtbare Dreiecke | Schatten zusätzlich | Draw Calls (davon Schatten) |
|---|---|---|---|
| Waldmannstrasse | 1.17 Mio. | 1.75 Mio. | 338 (180) |
| Wiese bei b485 | 0.79 Mio. | 1.44 Mio. | 325 (183) |
| Turmfuss b432 | 0.62 Mio. | 1.27 Mio. | 307 (183) |
| Tramhaltestelle | 1.01 Mio. | 1.65 Mio. | 326 (185) |
| Fellerstrasse | 0.90 Mio. | 1.42 Mio. | 305 (167) |
| zwischen den Zeilen | 1.27 Mio. | 2.03 Mio. | 331 (177) |

- `high`, zwei Orte: ganzes Bild 4.2 und 4.4 Mio. Dreiecke (davon Schatten 2.8 und 2.9), 356 und 342 Calls.
- Nacht 22.30 Uhr, Waldmannstrasse: 1.17 Mio. (`performance`), 1.41 Mio. (`high`), kein Schattendurchgang. Die von traffic gemeldeten 11.7 Mio. liessen sich dort nicht nachstellen; andere Orte nicht geprüft.
- Kapsel-Probe: Rampe Garage–Vorplatz–Strasse in beide Richtungen, Höhe höchstens 7 cm neben der Solllinie; das geschlossene Tor hält auf. Vier Gehstrecken im Quartier 2–13 cm über `ground()`, Halt an Wänden. Die fünfte startet in einem Möbel und bleibt stecken (Testpunkt).
- `setSignal` Rot, Gelb, Grün im Bild gesehen, alle 9 Lampen schauen gegen die Fahrtrichtung.
- `npx tsc --noEmit`: keine Fehler.

## Was fehlt oder schwach ist
- **Nicht geprüft:** iPhone, echte Grafikkarte, Bildrate, Texturspeicher, lange Fahrt mit Nach- und Entladen der Kacheln. Mit Auto wurde die Rampe nicht gefahren, nur mit der Fussgänger-Kapsel.
- **Schatten** zählen nicht zu den sichtbaren Dreiecken, kosten aber mehr als das Bild selbst. Mit ihnen liegt jeder Ort über 1.5 Mio. Für das iPhone zuerst dort sparen.
- **Bäume** sind aus der Nähe die grösste Schwäche: Blätter wirken wie grosse Schuppen, Fichtenäste wie Lappen. Überblendungen zeigen Punktraster, solange kein TAA läuft.
- Der Bau der Strassenflicken ist eckig, Asphalt im Schatten bläulich. An Wegrändern stehen einzelne Grashalme auf dem Belag.
- Ferne Häuser, Farben, Beschriftungen, Storen und Möblierung sind erfunden. Fassaden folgen Höhen und Umrissen der Daten, die Einteilung ist typisch, nicht Fenster für Fenster abgenommen.
- Spiegelungen in Scheiben sind nur Himmel und Umgebungslicht, keine echten Nachbarhäuser.
- Erster Bau braucht `raw/` (LiDAR, DHM25, Luftbild). Zusatzpaket in der Python-Umgebung: matplotlib (nur für Kontrollbilder). `build.sh` lief nie am Stück durch, nur Schritt für Schritt.

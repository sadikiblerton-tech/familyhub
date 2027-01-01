# interior: Wohnung, Treppenhaus, Lift, Tiefgarage, Rampe

System-id `interior` (`src/interior/index.ts`, `createSystems()`). Standort und Aufgaben für city/vehicle/traffic: `docs/handoff/interior-site.md`, maschinenlesbar `public/models/interior/site.json`.

## Was da ist
- 3.5-Zimmer-Wohnung im 5. OG von b485 (Boden y 22.47): Schlafzimmer, Bad, Küche, Wohnzimmer, Büro, Gang, Balkon; Treppenhaus über alle Geschosse, Lift mit 10 Halten, Keller- und Garagenkorridor, Tiefgarage mit 19 Feldern, Sektionaltor, Rampe, Vorbau mit Briefkästen.
- 720 000 Dreiecke, 48 Knoten, 271 Collider, 51 Anker, 54 Leuchten. Auslieferung 23 MB (Modell 9.7, Texturen 6.2, Lightmaps 7.3).
- Licht: drei gebackene Schichten (Himmel, Sonnenabpraller 07:30, Lampen) als Lightmap für Wände/Böden und als Eckenfarben für Möbel; dazu Echtzeitsonne, Spiegelungssonden je Zone, ein Planarspiegel zur Zeit (nicht auf `performance`).

## API
```ts
const I = ctx.get<Interior>('interior');
I.on(e => …)                    // dieselben Ereignisse als window-CustomEvent 'interior' (detail = e)
// e.type: outfit{outfit} | woke | bathroom | coffee | phone | door{id,open} | lift{level} | garageDoor{open} | zone{zone}
I.asleep(); await I.wakeUp();   // Spielbeginn: liegt im Bett, steht auf, danach hat der Spieler die Kontrolle
I.openWardrobe(); I.wear('buero'); OUTFITS   // alltag, buero, sommer, regen, winter
I.makeCoffee(); I.setLamp(room, on); I.setGarage(0|1); I.garageOpen; I.doors.get('D_FLAT').set(true, player)
I.lift.call(i); I.lift.place(i) // 0 = T, 1 = K, 2 = E, 3…9 = 1.–7. Stock (Wohnung = 7)
I.zone; I.roomAt(p); I.world(t, y, s); I.anchors; I.settle(); I.serialize()/deserialize()
```
- Türen: D_BED, D_OFFICE, D_BATH, D_FLAT, D_BALCONY, D_LOBBY, D_GARAGE, D_ENTRY. Griff, Falle und Hand über `rig.setHand`.
- `anchors.json`: `bed` (Liegepunkt, `sitEdge`, `stand`), `spawn`, `player_car` (Feld 5), `bay_1…19`, `door_*`, `lift_btn_*`, `coffee`, `basin`, `wardrobe`, `phone`, `sofa`, `garage_door`, `road`. Weltkoordinaten, `local` im Gebäudesystem. Immer aus der Datei lesen: das Bett wurde am Schluss um 40 cm verschoben.
- Kleider: `src/interior/outfit.ts` färbt Jacke, Hose und Schuhe der Spielfigur um (Material `cloth`, Teile an der Höhe erkannt). Der Schnitt bleibt gleich. `deserialize` löst das Ereignis `outfit` ebenfalls aus.
- Das Garagentor öffnet für ein Auto in der Fahrgasse oder auf der Rampe selbst und schliesst nach 14 s ohne Fahrzeug.
- `ctx.ui.fade` läuft in Echtzeit: `wear()` und Hinlegen brauchen in schrittweisen Tests echte Wartezeit.

## Neu bauen
`build.py` → `bake.sh all` (rund 8 min, im Hintergrund) → `cover.py` → `lm.py` → `export.py` → `pack.mjs mesh|tex|lm`, alles in `tools/interior/`. `bake.sh lm` oder `vtx` einzeln. Ändert sich nur Farbe oder Rauheit, reichen `build.py`, `export.py`, `pack.mjs mesh`. Ändert sich die Eckenzahl, muss `vtx` neu gebacken werden; `export.py` bricht sonst ab.

## Geprüft
- Kapseltest `tools/interior/walk.js` (Aufruf in der Datei/unten): Bett → Türen → Lift → Garage → Auto → Tor → Rampe, dazu ein Geschoss Treppe. Alle Schritte erreicht, allein und mit geladener Welt (`only=world,interior,character`). Liftfahrt 18.62 m, höchstens 0.053 m je 1/30 s.
- `node tools/shot.mjs --url '?t=7.5&d=2026-06-18&only=interior,character&q=performance' --evalfile tools/interior/walk.js --out test-out/interior/walk.png --size 320x180 --port 5661 --hud 0 --timeout 900`
- Bilder jedes Raums auf Augenhöhe um 07:30 (`high`), abends mit Lampen (`balanced`), mit Welt: Fenster, Balkon, Ostfassade, Vorbau, Dach, Rampe. Keine Shaderfehler; Befund 1 aus `01-BEFUNDE-koordination.md` ist behoben.
- Ablauf im Browser: Aufwachen, Schrank mit Menü, drei Outfits, Wohnungstür, Kaffee, Trinken, Spiegel, Handy, Frischmachen, Speichern/Laden (gleich vor und nach).
- Dreiecke inkl. Schatten ohne Welt: `performance` 0.54–0.92 Mio. in der Wohnung, 114–143 Aufrufe; `high` 0.95–2.04 Mio.
- Nicht auf einem iPhone gemessen. Bildrate nirgends gemessen.

## Mängel
- Mit Welt zusammen liegt der Blick aus der Wohnung bei 3.8–4.1 Mio. Dreiecken (`balanced`) und bis 666 Aufrufen (`high`). Das Budget (1.5 Mio. / 400) ist damit verfehlt; der grösste Teil kommt von der Welt. Vorschlag: world blendet in `zone` der Wohnung Gebäude und Bäume hinter dem Haus aus.
- Feine helle/dunkle Punkte an Kanten von Öffnungen, Büchergestell und Küchenfronten, auf kleinen Auflösungen deutlicher.
- Sonnenabpraller ist nur für 07:30 gebacken; am Nachmittag stimmt die Richtung des indirekten Lichts nicht. Lampen werfen keine Echtzeitschatten der Figur.
- Schatten der Sonne auf Teppich und Boden sind treppig (Kaskadenauflösung).
- Innenlicht im Kleiderschrank und an der Innenseite des Garagentors ist gerechnet, nicht gebacken.
- Nur 2 der 4 Schranktüren gehen auf. Schubladen, Kühlschrank, Backofen und Fenster lassen sich nicht öffnen; Nachbarwohnungen sind geschlossen.
- Hinlegen, Sofa, Fernseher, Lichtschalter, Liftmenü und Klingelknöpfe sind eingebaut, aber nicht einzeln im Bild geprüft. Handstellung an Klinke und Tasse nur grob geprüft.
- Mit einem fahrenden Auto nicht geprüft (Garage → Rampe → r244).

## An andere Pakete
- **character**: `walkTo` mit `heading` kreist um das Ziel, wenn die Endrichtung stark von der Gehrichtung abweicht (ab 0.35 m wird gedreht, aber weiter vorwärts gegangen). Umgangen: zuerst ohne `heading` gehen, dann drehen. Lange Strecken brechen nach 12 s + 3 s je Restmeter ab.
- **city**: Oben an der Rampe bleibt zwischen Vorplatz und Rampe links ein schmaler Keil ohne Asphalt (`test-out/interior/g_rampu.png`).

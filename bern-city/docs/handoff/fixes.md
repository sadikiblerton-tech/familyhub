# Übergabe: fixes
Nacharbeit nach der unabhängigen Durchsicht. Kein neues System, sondern Korrekturen quer durch die Module.

## Behoben
- **Spiegel**: Bild stimmt mit der Umgebung überein (`src/vehicle/mirror.ts`), angesehen mit `performance` und `balanced`.
- **Bäume, Sträucher**: Blätter und Kronen neu erzeugt (`tools/city/trees.py`, früher auch `leaves.py`, jetzt `foliage.py`; `src/world/vegetation.ts`, `lod.ts`, `glsl.ts`).
- **Spielplatz, Dächer, Bodenränder**: `tools/city/playground.py`, `roofs.py`, `ground.py`; offene Fugen am Liftturm geschlossen (`buildings.py`).
- **Figuren**: Gesichter, Haare, Kleidung (`tools/character/{people,skin,hair,anim}.py`), ruhende Lider, neue Ruhehaltung. Fehler in `src/character/rig.ts`: Der Rahmen der Hand war gespiegelt, Finger bogen sich nach hinten. Neu `thumbOnRim()` für das Lenkrad.
- **Autos**: Reifen, Scheiben, Schrauben und Achsen waren nach innen gedreht (`tools/vehicle/prims.py`, `car.py`, `bigveh.py`); Lack geglättet (`pack.mjs`, `smoothNormals`).
- **Licht**: Wohnung am Morgen weniger orange (`src/interior/index.ts` `light()`, `src/render/pipeline.ts`). Tiefgarage: schwarze Wand hinter Platz 5 (Lichtkarte, `tools/interior/lm.py`), keine Sonne auf den Autos (`GARAGE_SHADE`, `Environment.preRender`).
- **Bedienung**: Lift mit E; T schliesst das Handy; das Handy im Spiel zu öffnen konnte die Pause auslösen, weil das Freigeben der Maus als Escape galt (`src/input/input.ts`).
- **Festgefahrenes Auto** lässt sich zurücksetzen; Speichern in Liftfahrt und Tram endet auf festem Boden.
- **Touch**: Tempo und Meldungen mit dunklem Grund (`src/ui/style.css`).

## Schnittstellen
- `world.covered: boolean` setzt `interior`, wenn die Stadt von innen nicht zu sehen ist.
- `interior.garageShown: boolean`, ausgewertet in `src/gameplay/index.ts` für das eigene Auto.
- `LodInstances.cheapShadow`, `SetDef.sh` in `src/world/lod.ts`: eigenes Netz nur für den Schatten.
- `new Assets(renderer, anisotropy, maxImage)`: JPG darüber werden halbiert.
- `report(tag, r, lim = 3)` und `setup()` in `tools/gameplay/play.js`; `setup()` wartet, bis der Boden geladen ist.
- Spieltest: Gruppen `taste`, `stand`, `budget`.

## Neu erzeugen
- Stadt: Reihenfolge wie in `handoff/city.md`, danach `node tools/city/clear_lanes.mjs`.
- Autos: in `tools/vehicle` `python3 build.py <art>`, `python3 bigveh.py bus,tram`, dann `node tools/vehicle/pack.mjs <arten>`.
- Lichtkarten: in `tools/interior` `python3 lm.py`, dann `node tools/interior/pack.mjs lm` (gut zwei Minuten).
- Änderungen unter `tools/` wirken im Browser erst nach Neustart von Vite.

## Geprüft
`tsc`, `vite build`, Spieltest in fünf Aufrufen und die Tests für Figur, Auto und Verkehr: siehe `TEST_RESULTS.md`. Dazu die Standbilder der Durchsicht von denselben Kamerapunkten neu aufgenommen und angesehen (nicht alle nach der letzten Änderung).

## Offen, sieht man
Siehe `KNOWN_ISSUES.md`. Am auffälligsten: Haare und Kragen der Figuren aus der Nähe, helle dunkle Fenster in der Nacht, schwarzes kantiges Stück an der A-Säule, Decke und Strassenkleidung beim Schlafen. Nicht angegangen: weisse Punkte an Schränken, Startblick im Schlafzimmer, Karte beim Spielplatz. Auf einem iPhone wurde nichts geprüft; der gepackte Stand `out/` ist nicht neu.

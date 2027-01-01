# BERN – OPEN WORLD (Browser-Prototyp)

Spielbarer Prototyp auf Basis von Three.js (WebGL2) + TypeScript + Vite. Eigenständiges Paket, unabhängig von der Next.js-App im Repo-Root.

**Status:** Gameplay-Prototyp. Die Grafik ist stilisiert/prozedural und ausdrücklich **nicht fotorealistisch**.

## Starten
```
cd bern-open-world
npm install
npm run dev        # http://localhost:5173  (?q=low|medium|high|ultra)
```

## Tests
`node tools/playtest.mjs basic` (Dev-Server muss laufen): 33 Checks für Gehen, Sprinten, Springen, Kamera, Fahrzeug, Verkehr, Trams, Passanten, HUD, Wetter, Speichern.
`node tools/playtest.mjs story`: Autopilot spielt die sechs Missionen (noch nicht vollständig verifiziert).

## Daten und Lizenzen
- Karte: © OpenStreetMap-Mitwirkende, ODbL 1.0 (Gebäude, Strassen, Tramgleise, Bäume, POIs).
- Gelände: swissALTI3D © swisstopo (Open Government Data).
- Texturen, Modelle und Klänge sind prozedural im Code erzeugt; keine Fremd-Assets.
- Weltausschnitt LV95 E 2599500–2601650, N 1198800–1200150. `tools/build_world.py` erzeugt `public/data/` aus den Rohdaten in `raw/` (nicht eingecheckt).

## Aufbau
`src/data.ts` Geodaten, Kollision, Strassengraph, A* · `src/city.ts` Stadtgeometrie · `src/sky.ts` Tageszeit/Wetter · `src/vehicle.ts` Fahrphysik, KI-Verkehr, Trams · `src/peds.ts` Passanten · `src/player.ts` Spielfigur/Kamera · `src/game.ts` Missionen, Wirtschaft, Speichern · `src/hud.ts` HUD/Karte · `src/audio.ts` synthetisches Audio · `src/main.ts` Hauptschleife.

## Handy-Version (Stand dieser Änderung)

- **Touch-Steuerung** (`src/touch.ts`): Bewegungsstick links, Wischen rechts zum Umsehen, Tasten für Aktion, Springen,
  Sprinten, Ducken; im Fahrzeug Lenkbalken, Gas, Bremse, Handbremse, Licht, Hupe, Aussteigen. Empfindlichkeit,
  Tastengrösse und Seitenanordnung sind im Pausenmenü einstellbar. Sichere Bereiche (Notch) werden berücksichtigt.
- **Qualitätsstufen**: Performance, Balanced, High, Ultra; automatische Vorauswahl nach Gerät, dazu dynamische
  Renderauflösung (`?dr=0` schaltet sie ab).
- **Google-3D-Bern** (`src/gtiles.ts`): Mit einem eigenen Google-Maps-Schlüssel (Map Tiles API), der auf dem
  Titelbildschirm eingegeben und nur im Browser des Geräts gespeichert wird, streamt das Spiel Googles
  «Photorealistic 3D Tiles» als sichtbare Stadt. Spiellogik (Gelände, Kollision, Verkehr) bleibt auf swisstopo/OSM.
  Die Kacheln werden nur gestreamt und angezeigt, nicht gespeichert; die Google-Quellenangabe steht im Bild.
  **Mit echten Google-Daten ist dieser Modus noch nicht geprüft** (kein Schlüssel in der Entwicklungsumgebung).
  Geprüft ist die Lageberechnung mit einem Testmodell (`tools/mock_tiles.py`, unabhängig mit pyproj erzeugt):
  Abweichung unter 1 m in der Lage, wenige Millimeter in der Höhe.

Tests: `node tools/touchtest.mjs` (Touch, 18 Prüfungen im Format 844×390), `node tools/playtest.mjs basic`.

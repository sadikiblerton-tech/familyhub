# Testversion (Koordination) – fuer Integration und Korrektur
Aus einer Kopie des Standes 19:57 wurde eine private Testseite gebaut. Im Projekt selbst wurde dafuer kein Quellcode geaendert. Bitte uebernehmen:
1. **Startpunkt fehlt**: ohne gameplay-Paket faellt die Figur bei 0/0 durch die Welt (bei -200 m Ruecksetzung, kein Halt).
2. **Flotte** (`src/sim/fleet.ts`): geparkte Autos wurden ohne Blickfeldpruefung und mit Schatten in jeder Entfernung gezeichnet, 3.2 Mio. von 5.4 Mio. Dreiecken. In der Kopie: Kegelpruefung ab 14 m in `add()`, Schatten nur fuer LOD1, LOD1 bis 22 m und Sichtweite 200 m auf `performance`.
3. **Schatten auf `performance`**: 1 Kaskade, 2048, 45 m; `instances.farShadow = false`. Zusammen: draussen 5.5 -> 1.3 bis 1.8 Mio., 650 -> 316 bis 401 Aufrufe; Wohnung 8.8 -> 1.9 bis 3.0 Mio. (inkl. Schatten, 852x393, SwiftShader).
4. **Auslieferung** in Paketen zu 15 MB: `testversion/packs.ts.txt` (Laufzeit) und `tools/pack_build.py` (nach `vite build`).
Offen: Wohnung noch ueber Budget, 130 MB Download, keine Messung auf einem iPhone.

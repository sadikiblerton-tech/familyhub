# Standort des Spielbeginns (interior, verbindlich für city, vehicle, traffic)

Geschrieben von **interior**. Maschinenlesbar: `public/models/interior/site.json` (erzeugt von `tools/interior/site.py`, alle Punkte in Weltkoordinaten, dazu das lokale System).

> **Entschieden (Koordination)**: Diese Datei und `public/models/interior/site.json` sind verbindlich, city passt sich an. Aufgaben: `docs/handoff/00-ENTSCHEID-b485.md`. Stand: city hat Raster, Öffnungen, Geländeloch und Vorplatz übernommen; Treppenhauskopf und Liftschacht bleiben unter dem Dach (Bild von oben geprüft).

- **Gebäude `b485`**, Waldmannstrasse 25, östlichste Wohnscheibe an der Waldmannstrasse, freie Morgensonne (07:30, 18. Juni: Azimut 73°, Höhe 16.7°, gegen die Hüllen gerechnet).
- Lokales System: Ursprung (161.572, −89.443) = Nordwestecke. `t` nach Osten (0 Westfassade, 11.53 Ostfassade), `s` nach Süden (0 … 84.5). Welt: `x = 161.572 + 0.98202 t + 0.18878 s`, `z = −89.443 − 0.18878 t + 0.98202 s`. Drehung `rotation.y = 0.18992`.
- **Geschosse**: 8 Wohngeschosse, Böden `y = 9.17 + 2.66 k` (k = 0…7). Eingang auf Halbgeschoss `y = 7.84`. Bitte die Fassade von b485 auf dieses Raster legen.
- **Wohnung**: 5. OG, Boden `y = 22.47`, s 55.25 … 65.1, durchgehend von Ost nach West. Treppenhaus und Lift s 65.1 … 68.1.
- **Haupteingang**: `d307` (Vorbau s 65.19 … 68.09, t 11.53 … 19.58). `d306` bleibt ein normaler, geschlossener Eingang von city.
- **Tiefgarage** unter dem Hof: t 11.0 … 27.4, s 54 … 82, Boden `y = 3.85`, Decke oben `y = 6.7` (Bäume darüber dürfen bleiben).
- **Rampe** t 17.1 … 21.3, steigt nordwärts von s 54 (`3.85`) nach s 26 (`7.82`), Übergänge mit halber Neigung, sonst 16 %. Danach S-Kurve (`exitPath`) auf die Strasse **`r244`** bei t 28.4, s ≈ 13.5 (`y 7.74`), Fahrtrichtung Nord zur Waldmannstrasse.

## Was city bitte tut

1. **Geländeloch**: Im sichtbaren Gelände das Polygon `terrainHole` ausstanzen (Ränder decke ich mit Mauerkronen von 25 cm ab). Auch Gras, Bäume, Hecken und Landcover-Flächen dort weglassen.
2. **Physik-Höhenfeld**: Rapier kennt keine Löcher. Alle Höhenpunkte innerhalb von `heightfieldLower.ring` plus `margin` 1 m auf `to` (3.0) absenken, erst danach `addHeightfield`. Ich stelle Rampe, Mauern und einen begehbaren Kragen von 1.9 m rund ums Loch als Collider.
3. **Vorplatz**: `apron.ring` als Asphalt auf Geländehöhe (Anschluss Rampe–Strasse). Kein Zaun, keine Hecke (Hecke bei t ≈ 26), kein Pfosten zwischen t 17 und 31, s 10 … 27. Der Fussweg bei t ≈ 23.5 läuft darüber.
4. **Fassadenöffnungen** `openings`: an diesen Rechtecken weder Wand, Glas noch Rahmen und **keine Collider** (Wandstärke ≤ 0.35 m nach innen ist frei). Rahmen, Glas, Leibungen und Fensterbänke liefere ich. Innen hinter der Fassade darf keine weitere Geschossplatte oder Fläche die Wohnung (t 0.3 … 11.2, s 55.25 … 68.1, y 22.3 … 25.1) und den Treppenhausschacht (s 65.1 … 68.1, y 3.8 … 30.4) durchschneiden.
5. **Vorbau d307** (`porch`): von b485 weglassen, ich liefere ihn ganz.
6. **Balkon** meiner Wohnung (`balcony`: t 11.53 … 12.95, s 59.45 … 65.1, Platte 18 cm, Geländer 1.02 m: Betonbrüstung hell, Aluhandlauf) liefere ich. Die übrigen Balkone dürfen genau diese Masse haben, dann passen sie zusammen.

Mein Teil ist ab Modellladung immer sichtbar als Knoten `EXT_*` (Vorbau, Rampe, Garagentor, Fensterrahmen, Balkon); der Rest wird nur innen gezeichnet.

## Für vehicle

Startplatz des Spielerautos: `public/models/interior/anchors.json`, Eintrag `player_car` (x, y, z, heading). Fahrgasse t 16.2 … 22.2, Tor 4.0 × 2.25 m bei s 54.

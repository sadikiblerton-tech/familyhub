# Leistung (Stand 2.1.2027)
**Nicht gemessen: Bildrate auf iPhone oder echter Grafikkarte.** Alle Werte stammen aus headless Chromium mit Software-Rendering (4 Kerne, von mehreren Programmen geteilt). Der Auftraggeber meldete für die frühe Testversion (19:57) «lief nicht flüssig»; ob der jetzige Stand flüssig läuft, ist offen.

Voreinstellung `performance`, 1280x720, ganzes Bild samt Schatten. Ziel: 1.5 Mio. Dreiecke, 400 Aufrufe.

Gezählt am 2.1.2027 (`playtest --only budget`, Wohnung einzeln):

| Ort | Dreiecke | Aufrufe |
|---|---|---|
| Wiese | 1.15 Mio. | 182 |
| Spielplatz | 1.29 Mio. | 269 |
| Parkplatz | 1.24 Mio. | 280 |
| Weg | 1.69 Mio. | 254 |
| Waldmannstrasse | 1.43 Mio. | 319 |
| vor dem Startgebäude | 1.92 Mio. | 324 |
| Tiefgarage, Tor zu | 0.45 Mio. | 257 |
| Wohnzimmer | 1.61 Mio. | 348 |
| Küche | 2.10 Mio. | 344 |
| Schlafzimmer | 1.68 Mio. | 305 |

Je Ort eine Blickrichtung; andere können höher liegen, der Verkehr ändert die Werte leicht. Texturen der Materialien: 168 MB (156 Stück, ohne gemeinsame Texturen und Bildpuffer).

## Geändert in `fixes`
- Schatten der Stadtmodule auf `performance` mit der einfachsten Stufe; Stufen früher; Bahnschwellen ohne Schatten und nur nah.
- In geschlossener Tiefgarage und Liftkabine wird die Stadt nicht gezeichnet; das eigene Auto in der Garage nicht, solange niemand hineinsieht.

## Geändert in der Integration
- `performance`: eine Schattenkaskade (2048, 45 m), keine Schatten ferner Häuserteile und Kleinteile.
- Geparkte und fahrende Autos: Prüfung des Blickfelds ab 14 m, LOD1 bis 22 m, Sichtweite 200 m.
- Handys starten immer mit `performance`; im Menü lässt sich mehr wählen.
- Weicher Bodenschatten unter Autos und Spielfigur, weil die Umgebungsverdeckung dort fehlt (`src/sim/contact.ts`).

## Weitere Werte
Laden lokal 10–25 s im Testbrowser. Rechenzeit je Simulationsschritt 4.5 ms (vor der Integration gemessen). JS-Heap 497 MB, das ist für ein iPhone viel. Auslieferung rund 128 MB; als Pakete (`tools/pack_build.py`) lief der normale Start in 12 s von einem lokalen Server ohne Konsolenfehler.

# Leistung

## Nach den Korrekturen (2.1.2027)
**Kein iPhone gemessen.** Gezählt in Chromium mit Software-Grafik, Fenster 852×393, Aufrufe / Mio. Dreiecke samt Schatten. Die Strassenwerte stammen aus dem Spieltest und aus den Bildern in `test-out/final`, die Zimmer aus der Sicht der Figur (teuerstes von wenigen Bildern, nicht jede Blickrichtung).

| Ort | Aufrufe / Mio. |
|---|---|
| Wiese, Parkplatz, Weg, Strasse, vor dem Haus | 120 bis 203 / 0.47 bis 0.79 |
| Spielplatz | 247 / 0.70 |
| Tramhaltestelle mit vollem Tram (teuerste Richtung) | 336 / 1.26 (vorher 1.61) |
| Schlafzimmer | 143 / 0.61 |
| Wohnzimmer | 262 / 1.03 |
| Küche | 138 / 0.64 |
| Flur | 327 / 1.36 |
| Treppenhaus | 284 / 0.64 |
| Tiefgarage | 46 / 0.19 |

- Mit einer frei gesetzten Testkamera an der Wohnungstür kam einmal 331 / **1.53** vor, knapp über der Grenze. Im Spielablauf nicht gesehen.
- Neu hinzu kamen die Füllkörper der Häuser für den Schatten (28 000 Dreiecke im ganzen Gebiet), Haare der Spielfigur (16 500) und Schwertlilien. Eingespart sind rund 55 000 schmale Dreiecke an Fassade und Balkon des eigenen Hauses, wenn man nicht davor steht.
- Texturen wurden nicht neu gemessen; es kamen keine grossen dazu (letzte Messung 282 bis 285 MB).
- Download **65.5 MB**, Ziel 60 MB weiterhin nicht erreicht: Start 41.8, Programm 2.3, Personen 10.2, Wohnung 6.0, Übriges 5.1. Weniger ginge nur mit stärker verdichteten Texturen von Haut, Kleidung, Boden und Wänden.


## Ruckeln und Download, zweite Runde (2.1.2027)
**Kein iPhone gemessen.** Headless Chromium ohne Grafikkarte, Prozessor 4-fach gebremst, Rechner gleichzeitig von anderen Arbeiten belastet (Last 9 bis 13). Gezählt ist nur die Rechenzeit des Spiels pro Bild, nicht das Zeichnen selbst. Der Lauf «vorher» hatte etwas mehr Fremdlast, der Abstand ist darum eher zu gross. «Nachher» enthält auch Änderungen an Welt und Modellen aus derselben Zeit.

| | vorher | nachher |
|---|---|---|
| Gehen, Median / 95 % | 50 / 110 ms | 26 / 56 ms |
| Fahren, Median / 95 % | 55 / 177 ms | 33 / 69 ms |
| Neuer Speicher pro Bild, Gehen | 487 KB | 352 KB |
| Neuer Speicher pro Bild, Fahren (zwei Läufe) | 506 und 662 KB | 669 und 363 KB, also nicht gesichert besser |
| Nachladen nach dem Start, ungebremst: Lücken über 50 ms | 14, längste 159 ms | 6, davon die zwei ersten Bilder 507 und 238 ms, danach höchstens 62 ms |
| Download ganz (`out/`) | 77.5 MB | 65.5 MB |
| davon vor dem Startknopf | 52.8 MB | 44.8 MB |

Das Ziel von 60 MB ist nicht erreicht. Die grössten Posten sind Figurentexturen, Boden- und Wandschichten und die Gebäudekacheln.

- Matrizen: ein Durchgang durch die Szene pro Bild statt einer je Schattenkarte, verborgene Äste werden übersprungen (`src/core/matrices.ts`).
- Shader werden nach dem Nachladen einzeln übersetzt und nur, wenn sie neu sind.
- Modelle werden in zwei Nebenprogrammen entpackt, wo das erlaubt ist, sonst wie bisher.
- Kartenblatt wird in Scheiben gemalt, die kleine Karte nur bei Änderung. Bildschirme im Auto werden nur in der Egosicht häufig neu gemalt.
- Der Verkehr benutzt seine Listeneinträge wieder.
- Physikprogramm als eigene Datei, Gelände als Differenzen in 2-mm-Stufen, Modelle dichter gepackt (grösster Lagefehler 0.24 mm), gebackenes Licht der Wohnung als WebP.
- Grösster verbliebener Halt: `groundColliders` in `src/world/tiles.ts`, siehe `NOTIZ_LEISTUNG.md`.

## Gemeinsamer Stand (2.1.2027, gepackter Bau in `out/`)
Grenze für das Telefon: 1.5 Mio. Dreiecke samt Schatten, 400 Aufrufe, 350 MB Texturen in jedem Bild. Ziel für den Download: 60 MB.

**An allen gemessenen Orten eingehalten, der Download nicht.** Die Bildrate auf einem echten iPhone ist nicht gemessen.

Chromium mit Software-Grafik, Fenster 852×393, Dichte 3, iPhone-Kennung, strenge Inhaltsrichtlinie, kein Zugriff nach aussen. Gezählt wird, was wirklich an die Grafik geht, samt Schatten, Spiegelkarten und Nachbearbeitung. Je Ort 12 Blickrichtungen, angegeben ist die teuerste. Aufrufe / Mio. Dreiecke.

| Ort | üblich | Schattenkarte neu | Spiegelkarte des Raums neu | Texturen |
|---|---|---|---|---|
| Schlafzimmer | 189 / 0.92 | 287 / 1.23 | 286 / 1.31 | 282 MB |
| Wohnzimmer | 231 / 0.96 | 331 / 1.31 | 323 / 1.30 | 283 MB |
| Küche | 243 / 1.05 | 339 / 1.35 | 339 / 1.36 | 284 MB |
| Flur | | | 359 / **1.47** | |
| Treppenhaus, Wohnungstüre offen | 272 / 0.92 | **376** / 1.29 | 367 / 1.28 | 284 MB |
| Tiefgarage | 69 / 0.25 | 69 / 0.25 | 72 / 0.25 | 285 MB |
| Startplatz | 274 / 0.92 | 354 / 1.13 | | 285 MB |
| Spielplatz | 204 / 0.76 | 293 / 1.01 | | 281 MB |
| Tramhaltestelle | 225 / 0.92 | 281 / 1.07 | | 281 MB |
| Ladenplatz | 240 / 0.92 | 318 / 1.15 | | 281 MB |
| Weg bei den Läden | 234 / 0.80 | 315 / 1.03 | | 281 MB |
| am Steuer, nach der Anfahrt | 297 / 1.14 | 357 / 1.30 | | 281 MB |

- Dazu kommen Bildpuffer von 12 MB (1074×495). JavaScript-Speicher 430 bis 485 MB, das ist für ein iPhone viel.
- Gemessen mit mehr Leuten als im Spiel: Auf der Telefonstufe sind um 9.30 Uhr nur 3 bis 10 Personen im ganzen Gebiet unterwegs, meist ist niemand zu sehen. Für die Messung waren es so viele, dass 2 bis 8 in Sichtweite waren.
- In der Spalte Spiegelkarte ist auch ein Bild mit neuer Schattenkarte enthalten; die beiden fallen nie zusammen.
- Im Treppenhaus schwanken die Werte mit dem Verkehr vor dem Fenster (359 bis 376 Aufrufe in vier Läufen nach der Änderung).
- «Am Steuer»: Der Wagen fuhr 5 s an und stand beim Zählen am Zaun der Tramlinie. Während echter Fahrt mit Fingern (ein Bild, 39 km/h): 140 / 0.55.

### Download
| | vorher (erster gemeinsamer Bau) | jetzt |
|---|---|---|
| bis zum Startknopf | 56.2 MB | **52.8 MB** |
| alles | 89.6 MB | **77.5 MB** |

Pakete: Start 47.0, Personen 10.3, Wohnung 9.0, Übriges 5.3 MB; Programm 6.4 MB. Verdichtet der Server Skripte (gzip), sind es beim Programm rechnerisch rund 4 MB weniger; der Testserver tut das nicht. Kein Paket ist grösser als 32 MB.

Das Ziel von 60 MB ist bis zum Start erreicht, gesamt nicht. Die grössten Posten sind Wohnungsmodell (9.9 MB unverdichtet), Boden- und Wandtexturen (11.9 MB), Spielfigur (5.8 MB), Häuser und Gelände. Die Bodentexturen stärker zu verdichten (rund 4 MB weniger) wurde geprüft und verworfen: Asphalt bekam sichtbare gelbe und blaue Flecken.

### Was dafür geändert wurde
- **Spiegelkarten der Räume** wurden ohne Rücksicht auf die Grenze gezeichnet: bis 564 Aufrufe und 2.03 Mio. Dreiecke, jeweils einige Bilder lang beim Raumwechsel und alle 45 s. Jetzt ohne Bäume, Kleinteile und Möbel anderer Räume, nie im selben Bild wie die Schattenkarte.
- Im Treppenhaus werfen das Stockwerk darunter und die Zimmer hinter Flur und Wohnzimmer keinen Schatten mehr (vorher bis 405 Aufrufe).
- Haut und Oberflächen der Passanten sowie Oberflächen der Spielfigur stärker verdichtet (`tools/character/pack.mjs`); aus 1 m Abstand im Vergleich kein Unterschied gesehen. Übrige Texturen verlustfrei dichter gepackt (`tools/rezstd.mjs`).

Die zwei folgenden Teile beschreiben die Fassungen **vor** der Zusammenführung und bleiben als Vergleich stehen. Ihre Messorte sind verschieden.

## Telefonfassung vor der Zusammenführung: vorher und nachher

**Die Bildrate auf einem echten Telefon ist hier nicht messbar.** Gemessen wurde in Chromium mit Software-Grafik und Telefon-Fenster (852×393, Pixeldichte 3, iPhone-Kennung). Zählwerte (Aufrufe, Dreiecke, Texturen, Download) gelten so auch auf dem Gerät. Zeiten sind nur untereinander vergleichbar. Auf dem Gerät hilft Pause, Grafik, "Leistung anzeigen" und ein Bildschirmfoto davon.

Vorher ist Stand 775de55. Nachher steht zweimal: "gleiche Welt" ist der neue Code mit der alten Welt (nur das ist ein fairer Vergleich), "Welt jetzt" enthält auch die Arbeit an Grün, Boden und Bauten (Stand nach 77a3359, samt damals noch nicht eingetragenen Dateien).

### Stand nach der Nachbesserung (der Bau in out/)
Gemessen am fertigen Paket unter strenger Inhaltsrichtlinie (kein Nachladen von fremden Servern), Fenster 852×393, Dichte 3. Aufrufe / Mio. Dreiecke. "Rundblick" ist der teuerste von 12 Blickwinkeln am selben Ort, im Bild mit neu gezeichneter Schattenkarte.

| Ort | üblich | vor der Nachbesserung | Schatten neu | vor der Nachbesserung | Rundblick, Schatten neu |
|---|---|---|---|---|---|
| Strasse | 183 / 0.65 | 152 / 0.57 | 259 / 0.98 | 228 / 0.89 | 290 / 1.14 |
| Wiese | 150 / 0.63 | 144 / 0.63 | 234 / 0.95 | 226 / 0.95 | 260 / 1.03 |
| Tramhaltestelle | 191 / 0.62 | 186 / 0.59 | 250 / 0.81 | 241 / 0.78 | 260 / 1.00 |
| Fahren | 144 / 0.59 | 138 / 0.57 | 201 / 0.84 | 199 / 0.82 | 315 / 1.33 |
| Tiefgarage | 33 / 0.12 | 33 / 0.12 | 35 / 0.12 | 33 / 0.12 | 41 / 0.14 |
| Schlafzimmer | 213 / 1.06 | 213 / 1.09 | 314 / 1.44 | 315 / 1.58 | 343 / **1.49** (vorher 1.64) |
| Ladenplatz | 161 / 0.68 | 160 / 0.71 | 220 / 0.91 | 217 / 0.93 | 269 / 0.98 |

- **Die Grenze von 1.5 Mio. Dreiecken und 400 Aufrufen ist an allen gemessenen Orten eingehalten**, auch in den teuren Bildern. Im Schlafzimmer ist der Abstand klein (1.49).
- Das Ziel "unter 250 Aufrufe" gilt für übliche Bilder an den Messorten, nicht für die Bilder mit neuem Schatten und einzelne Blickwinkel beim Fahren (257).
- Draussen ist ein übliches Bild durch die neuen Einzelheiten an der Strasse etwas teurer geworden.
- Beim Fahren wird die stehende Schattenkarte alle 30 bis 60 Bilder neu gezeichnet (8 mal in 360 Bildern). Der Wagen steht in dieser Messung am Ende am Zaun der Tramlinie, der jetzt ein Hindernis ist.
- Texturen 308 MB, Bildpuffer 12 MB (bei 1193×550). Die Zahl stammt vom vorletzten Bau, danach änderten nur Farbtöne zweier Lifttürme.
- Download bis zum Startknopf **55.5 MB**, mit allem Nachgeladenen **88.6 MB**. Die Grenze von 60 MB gilt also nur bis zum Spielstart. Personen (18.1), Wohnung (9.6) und Übriges (5.3) kommen danach.

Alles Folgende ist der Bericht von vorher (Stand 76aecf3) und bleibt als Vergleich stehen.

### Ein übliches Bild (Aufrufe / Mio. Dreiecke, samt Schatten)
| Ort | vorher | gleiche Welt | Welt jetzt |
|---|---|---|---|
| Strasse | 405 / 1.70 | 160 / 0.87 | 153 / 0.57 |
| Wiese | 254 / 1.81 | 154 / 0.99 | 137 / 0.60 |
| Tramhaltestelle | 270 / 1.30 | 196 / 0.89 | 180 / 0.57 |
| Fahren | 345 / 1.34 | 145 / 0.80 | 139 / 0.57 |
| Tiefgarage | 272 / 1.81 | 34 / 0.12 | 34 / 0.12 |
| Schlafzimmer | 350 / 2.54 | 229 / 1.48 | 213 / 1.09 |

Zeichendurchgänge pro Bild: 16 vorher, 9 bis 10 nachher. "Nachher" ist der mittlere Wert aus 6 Bildern; die Auflösung war 1074×495 (Stufe 1), vorher 1065×491.

Ab und zu wird die stehende Schattenkarte neu gezeichnet: nach 7 m Weg, wenn die Sonne 0.2 Grad gewandert ist (bei 12-facher Zeit rechnerisch alle 4 s) oder wenn eine Kachel oder Türe ändert. Dieses Bild ist teurer. Strasse: 255 / 1.43 (gleiche Welt), 228 / 0.89 (Welt jetzt). In einem früheren Lauf mit der alten Welt lag die Wiese in einem solchen Bild bei 250 / 1.61, also über der Grenze von 1.5 Mio. Mit der neuen Welt ist das teure Bild nur an der Strasse gemessen.

### Rechenzeit, Prozessor 4-fach gebremst (Median / 95 %, ms, gleiche Welt)
| Ort | Simulation vorher | nachher | Bild vorbereiten vorher | nachher |
|---|---|---|---|---|
| Strasse | 15.1 / 27.1 | 5.6 / 13.4 | 14.2 / 46.1 | 9.2 / 13.2 |
| Wiese | 14.0 / 23.2 | 3.3 / 8.5 | 12.9 / 23.3 | 9.4 / 12.1 |
| Tramhaltestelle | 13.2 / 22.9 | 2.8 / 7.0 | 10.5 / 17.8 | 5.8 / 7.4 |
| Fahren | 15.7 / 25.3 | 4.9 / 8.2 | 16.0 / 43.0 | 7.7 / 9.4 |
| Tiefgarage | 12.8 / 18.2 | 2.9 / 7.0 | 12.1 / 17.7 | 3.6 / 4.9 |
| Schlafzimmer | 11.9 / 17.9 | 3.5 / 8.3 | 12.9 / 16.8 | 8.5 / 11.2 |

Beide Stände liefen direkt nacheinander, aber auf einem Rechner, den andere Arbeiten mitbenutzten. Das Zeichnen selbst war dabei abgeschaltet.
Neu angelegter Speicher pro Bild: 2800 bis 2970 KB vorher, 200 bis 325 KB nachher.

### Download und Speicher
| | vorher | gleiche Welt | Welt jetzt |
|---|---|---|---|
| bis zum Startknopf | 134.4 MB | 57.5 MB | 55.5 MB |
| alles, auch das Nachgeladene | 134.4 MB | 91.8 MB | 88.5 MB |
| Texturen im Grafikspeicher | 322 MB | 377 bis 390 MB | 308 bis 321 MB |
| JavaScript-Speicher | 413 bis 427 MB | 406 bis 423 MB | nicht gemessen |
| bis zum Startknopf, lokaler Server | 9.3 s | 11.6 s | 13.1 s |

- Mit der alten Welt ist der Texturspeicher **grösser** als vorher, weil nun alle Texturen vorab geladen werden statt beim ersten Anblick. Erst die KTX2-Texturen der neuen Welt bringen ihn unter 350 MB.
- Der JavaScript-Speicher ist praktisch gleich geblieben.
- Der Start dauert ohne Netzzeit 2 bis 4 s länger, weil die Shader hinter dem Ladebalken übersetzt werden. Dafür kamen pro Ort nur noch 0 bis 2 neue Shader beim Spielen dazu (vor dem Vorwärmen 3 bis 8).
- Wer in der Wohnung beginnt, lädt vor dem Start zusätzlich 9.6 MB.

### Halte beim Nachladen nach dem Start
Aufgaben über 50 ms, Zeichnen abgeschaltet: 59 Stück, zusammen 4.9 s (alte Welt); 17 Stück, zusammen 1.3 s (neue Welt, Personen und Kollisionsnetze in kleinen Stücken). Welt und Rechnerlast waren verschieden, der Vergleich zeigt nur die Richtung. Die 17 gelten **mit** der Änderung an `src/world/tiles.ts`, die in `docs/NOTIZ_LEISTUNG.md` steht und dort noch eingebaut werden muss.

### Was geändert wurde
- Schatten: stehende Karte wird behalten, kleine Karte für Bewegtes. Keine Tiefenkopie, weniger Bloom-Stufen, kleineres Bildformat.
- Autos: Teile zusammengefasst, Ferne einfacher. Personen: Ferne einfacher, Verborgenes wird weder gezeichnet noch bewegt.
- In Garage und Lift wird die Aussenwelt weggelassen, in der Wohnung nur gezeichnet, was hinter Fenstern liegt.
- Feste 60 Schritte pro Sekunde mit Zwischenbildern, gleichmässiger Takt mit 60 oder 30 Bildern.
- Automatik mit 10 Stufen: Auflösung bis 60 %, Schatten, Rasen, Bloom, Verkehr und Leute, Sichtweite. Wird pro Gerät gespeichert.
- Pakete in vier Gruppen (Start, Personen, Wohnung, Rest), verdichtet, 14 MB Unbenutztes weggelassen.

### Automatik gegen nachgestellte Geräte
Reine Rechnung mit angenommenen Grafikzeiten, **kein echtes Gerät**. Letzte 20 s des Laufs:
| angenommene Grafikzeit bei voller Auflösung | Ergebnis |
|---|---|
| 8 ms, 18 ms | 60 Bilder/s |
| 26 ms | 59.6 Bilder/s mit kleinerer Auflösung |
| 45 ms, 80 ms | gleichmässige 30 Bilder/s |
| 10 ms, nach 60 s 24 ms (Gerät wird heiss) | 60 Bilder/s |

Die Automatik probiert von Zeit zu Zeit eine bessere Stufe. Misslingt das, folgt ein kurzes Ruckeln, und der nächste Versuch kommt später (bis 300 s).

### Geprüft
Beide Startpunkte, gehen, Autotüren, einsteigen, fahren, bremsen, aussteigen, Wohnungstüre, Lift vom 5. Stock in die Tiefgarage, Garagentor öffnen, Verlust und Rückkehr der Grafik (draussen und im Lift, neue Welt), Pausenmenü, Anzeige, Qualität "high". Keine Fehler im Protokoll des Spiels. Einsteigen und Fahren wurden über die Spielfunktionen und eingespeiste Eingaben geprüft, nicht mit Fingern. Die Fahrt durch das offene Garagentor wurde damals nicht geprüft; nach der Nachbesserung schon, mit Fingergesten.

### Offen
- Bildrate, Wärme und Speichergrenze auf einem echten iPhone.
- Mit der alten Welt gehen nach einem Grafikverlust Boden- und Fassadentexturen verloren (schwarz); mit den KTX2-Texturen der neuen Welt nicht mehr.
- Der Spiegel im Lift war in der Telefonstufe schwarz; seit der Nachbesserung ist es eine matte Metallfläche.

Messwerkzeuge: `test-out/leistung/` (`a.mjs` Zählwerte, `b.mjs` Rechenzeit, `h.mjs` Download, `bg.mjs` Nachladen, `ladder.mjs` Automatik, `fn.mjs` und `x.mjs` Abläufe).

## Hauptfassung vor der Zusammenführung (2.1.2027)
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

### Geändert in `fixes`
- Schatten der Stadtmodule auf `performance` mit der einfachsten Stufe; Stufen früher; Bahnschwellen ohne Schatten und nur nah.
- In geschlossener Tiefgarage und Liftkabine wird die Stadt nicht gezeichnet; das eigene Auto in der Garage nicht, solange niemand hineinsieht.

### Geändert in der Integration
- `performance`: eine Schattenkaskade (2048, 45 m), keine Schatten ferner Häuserteile und Kleinteile.
- Geparkte und fahrende Autos: Prüfung des Blickfelds ab 14 m, LOD1 bis 22 m, Sichtweite 200 m (jetzt 16 m und höchstens 180 m, aus der Telefonfassung).
- Handys starten immer mit `performance`; im Menü lässt sich mehr wählen.
- Weicher Bodenschatten unter Autos und Spielfigur, weil die Umgebungsverdeckung dort fehlt (`src/sim/contact.ts`).

### Weitere Werte
Laden lokal 10–25 s im Testbrowser. Rechenzeit je Simulationsschritt 4.5 ms (vor der Integration gemessen). JS-Heap 497 MB, das ist für ein iPhone viel. Auslieferung rund 128 MB; als Pakete (`tools/pack_build.py`) lief der normale Start in 12 s von einem lokalen Server ohne Konsolenfehler.

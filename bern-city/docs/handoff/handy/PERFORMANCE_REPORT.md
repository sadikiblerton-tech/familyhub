# Leistung auf dem Telefon: vorher und nachher

**Die Bildrate auf einem echten Telefon ist hier nicht messbar.** Gemessen wurde in Chromium mit Software-Grafik und Telefon-Fenster (852×393, Pixeldichte 3, iPhone-Kennung). Zählwerte (Aufrufe, Dreiecke, Texturen, Download) gelten so auch auf dem Gerät. Zeiten sind nur untereinander vergleichbar. Auf dem Gerät hilft Pause, Grafik, "Leistung anzeigen" und ein Bildschirmfoto davon.

Vorher ist Stand 775de55. Nachher steht zweimal: "gleiche Welt" ist der neue Code mit der alten Welt (nur das ist ein fairer Vergleich), "Welt jetzt" enthält auch die Arbeit an Grün, Boden und Bauten (Stand nach 77a3359, samt damals noch nicht eingetragenen Dateien).

## Stand nach der Nachbesserung (der Bau in out/)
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

## Ein übliches Bild (Aufrufe / Mio. Dreiecke, samt Schatten)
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

## Rechenzeit, Prozessor 4-fach gebremst (Median / 95 %, ms, gleiche Welt)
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

## Download und Speicher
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

## Halte beim Nachladen nach dem Start
Aufgaben über 50 ms, Zeichnen abgeschaltet: 59 Stück, zusammen 4.9 s (alte Welt); 17 Stück, zusammen 1.3 s (neue Welt, Personen und Kollisionsnetze in kleinen Stücken). Welt und Rechnerlast waren verschieden, der Vergleich zeigt nur die Richtung. Die 17 gelten **mit** der Änderung an `src/world/tiles.ts`, die in `docs/NOTIZ_LEISTUNG.md` steht und dort noch eingebaut werden muss.

## Was geändert wurde
- Schatten: stehende Karte wird behalten, kleine Karte für Bewegtes. Keine Tiefenkopie, weniger Bloom-Stufen, kleineres Bildformat.
- Autos: Teile zusammengefasst, Ferne einfacher. Personen: Ferne einfacher, Verborgenes wird weder gezeichnet noch bewegt.
- In Garage und Lift wird die Aussenwelt weggelassen, in der Wohnung nur gezeichnet, was hinter Fenstern liegt.
- Feste 60 Schritte pro Sekunde mit Zwischenbildern, gleichmässiger Takt mit 60 oder 30 Bildern.
- Automatik mit 10 Stufen: Auflösung bis 60 %, Schatten, Rasen, Bloom, Verkehr und Leute, Sichtweite. Wird pro Gerät gespeichert.
- Pakete in vier Gruppen (Start, Personen, Wohnung, Rest), verdichtet, 14 MB Unbenutztes weggelassen.

## Automatik gegen nachgestellte Geräte
Reine Rechnung mit angenommenen Grafikzeiten, **kein echtes Gerät**. Letzte 20 s des Laufs:
| angenommene Grafikzeit bei voller Auflösung | Ergebnis |
|---|---|
| 8 ms, 18 ms | 60 Bilder/s |
| 26 ms | 59.6 Bilder/s mit kleinerer Auflösung |
| 45 ms, 80 ms | gleichmässige 30 Bilder/s |
| 10 ms, nach 60 s 24 ms (Gerät wird heiss) | 60 Bilder/s |

Die Automatik probiert von Zeit zu Zeit eine bessere Stufe. Misslingt das, folgt ein kurzes Ruckeln, und der nächste Versuch kommt später (bis 300 s).

## Geprüft
Beide Startpunkte, gehen, Autotüren, einsteigen, fahren, bremsen, aussteigen, Wohnungstüre, Lift vom 5. Stock in die Tiefgarage, Garagentor öffnen, Verlust und Rückkehr der Grafik (draussen und im Lift, neue Welt), Pausenmenü, Anzeige, Qualität "high". Keine Fehler im Protokoll des Spiels. Einsteigen und Fahren wurden über die Spielfunktionen und eingespeiste Eingaben geprüft, nicht mit Fingern. Die Fahrt durch das offene Garagentor wurde damals nicht geprüft; nach der Nachbesserung schon, mit Fingergesten.

## Offen
- Bildrate, Wärme und Speichergrenze auf einem echten iPhone.
- Mit der alten Welt gehen nach einem Grafikverlust Boden- und Fassadentexturen verloren (schwarz); mit den KTX2-Texturen der neuen Welt nicht mehr.
- Der Spiegel im Lift war in der Telefonstufe schwarz; seit der Nachbesserung ist es eine matte Metallfläche.

Messwerkzeuge: `test-out/leistung/` (`a.mjs` Zählwerte, `b.mjs` Rechenzeit, `h.mjs` Download, `bg.mjs` Nachladen, `ladder.mjs` Automatik, `fn.mjs` und `x.mjs` Abläufe).

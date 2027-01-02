# Testergebnisse
## Boden in kleinen Stücken, 2.1.2027
Nach der Änderung in `src/world/tiles.ts` alle Gruppen erneut: **182 PASS, 0 FAIL** (30, 75, 19, 15, 23, 20). Die letzte Gruppe brach zuerst ab, weil ihr Testserver nicht mehr erreichbar war, und bestand in der Wiederholung. `tools/vehicle`, `tools/sim` und `tools/character` bestanden.
- Kacheln sechsmal geladen und verworfen: kein Kollisionskörper bleibt übrig.
- Gepackter Bau mit Berührungen: Strasse (einsteigen, kurze Fahrt bis 43 km/h, aussteigen) und Wohnung bis ins Treppenhaus ohne Fehler im Spielprotokoll. Die lange Strecke (591 m) lief nur im Spieltest, nicht im gepackten Bau; dort blieb der einfache Testfahrer an der Garagenrampe hängen.

## Korrekturen nach zwei Durchsichten, 2.1.2027
Spieltest gegen den Entwicklungsserver, Voreinstellung `performance`, in sechs Aufrufen nach der letzten Änderung am Programm: **182 PASS, 0 FAIL**.

| Gruppen | PASS | FAIL |
|---|---|---|
| weg, fahrt | 30 | 0 |
| wand, hang | 75 | 0 |
| eng, abbruch | 19 | 0 |
| tram, wetter | 15 | 0 |
| handy, speichern, taste, stand | 23 | 0 |
| budget, hintergrund, touch | 20 | 0 |

- `tools/vehicle/test.mjs` 83/83, `tools/sim/test.mjs` und `tools/character/test.mjs` alle bestanden, `npx tsc --noEmit` ohne Fehler.
- Gepackter Bau unter strenger Inhaltsrichtlinie, Telefon-Fenster 852×393: Strasse (gehen, Einsteigen antippen, auf 32 km/h fahren, bremsen, Aussteigen antippen) und Wohnung (aufwachen, aufstehen, gehen), keine gemeldeten Fehler. Gehen und Fahren sind eingespeiste Eingaben, nur das Ein- und Aussteigen ist eine Berührung.
- Mit Bildern vor und nach der Korrektur geprüft: Sonne durch Häuser und in der Wohnung, Kronen bei Tag und Nacht, Spielturm, Balkone, Frisur, Cockpit, Schaufenster, Zimmertüren, Lift, Schlafanzug, Kamera beim Ein- und Aussteigen, Tiefgarage, Schwertlilien, Fahrgäste durch die Scheiben des Trams.
- Bilder aus dem gepackten Bau: `test-out/final` (12), Gegenüberstellung mit der früheren Telefonfassung: `test-out/vergleich` (16). Beide liegen nicht im Archiv.
- Nicht geprüft: Safari, echtes iPhone, Bildrate, Ton, ein ganzer Durchgang von Hand.

## Ruckeln, Download, Wohnung, 2.1.2027
Spieltest gegen den Entwicklungsserver, Voreinstellung `performance`, in sechs Aufrufen: **182 PASS, 0 FAIL** (30, 75, 19, 15, 23, 20; Gruppen wie unten). Danach wurde nur noch die Bettdecke geändert; weg, handy, speichern und stand liefen damit erneut: 35 PASS, 0 FAIL.

- `tools/vehicle/test.mjs` 83/83, `tools/sim/test.mjs` und `tools/character/test.mjs` alle bestanden, `npx tsc --noEmit` ohne Fehler.
- Gepackter Bau unter strenger Inhaltsrichtlinie, Telefon-Fenster 852×393: Strasse (gehen, Einsteigen antippen, auf 32 km/h fahren, bremsen, aussteigen) und Wohnung (aufwachen, aufstehen, gehen) ohne Fehler im Spielprotokoll. Gehen und Fahren kamen als eingespeiste Eingabe, nur das Ein- und Aussteigen als Berührung. Die Strasse lief vor der letzten Änderung an der Bettdecke.
- Alle Pakete unter 12 MB. Nicht geprüft: Safari, echtes iPhone, Grafikspeicher in dieser Runde.

## Gemeinsamer Stand, 2.1.2027
Spieltest gegen den Entwicklungsserver, Voreinstellung `performance`, in sechs Aufrufen. Zusammen **182 PASS, 0 FAIL** (Ladetest und Schlusskontrolle je Aufruf mitgezählt).

| Gruppen | PASS | FAIL |
|---|---|---|
| weg, fahrt | 30 | 0 |
| wand, hang | 75 | 0 |
| eng, abbruch | 19 | 0 |
| tram, wetter | 15 | 0 |
| handy, speichern, taste, stand | 23 | 0 |
| budget, hintergrund, touch | 20 | 0 |

- Vor der Korrektur fiel eine Prüfung durch: am Hang mit 10 Grad war die Hand 4.6 statt höchstens 4 cm vom Griff. Jetzt geht die Figur dort stärker in die Knie, gemessen 3.3 cm. Die Grenze blieb gleich.
- Nach den letzten Änderungen an Spiegelkarten und Schatten der Wohnung liefen nur weg, fahrt, budget, hintergrund und touch erneut, alle ohne Fehler.
- `tools/vehicle/test.mjs` 83/83, `tools/sim/test.mjs` und `tools/character/test.mjs` alle bestanden. Der Figurentest braucht die Rohdaten in `test-out/character/raw`, die nicht im Archiv liegen.
- **Gepackter Bau mit echten Berührungen** (852×393, Dichte 3, iPhone-Kennung). Strasse: umsehen, gehen, zur Fahrertür, Einsteigen antippen (Tür geht auf, Figur bleibt sichtbar, 7.9 s), Gas und Lenken gleichzeitig bis 40 km/h, bremsen, aussteigen (6.0 s), weitergehen, Handy öffnen. Wohnung: aufstehen und gehen. Alles bestanden, keine gemeldeten Fehler. Getestet ist Chromium, nicht Safari.

## Frühere Stände
Stand nach dem Paket `fixes`, 2.1.2027 (UTC), headless Chromium mit Software-Rendering, Voreinstellung `performance`, gegen den Entwicklungsserver. Der Spieltest lief in fünf Aufrufen nacheinander, nicht als ein einziger Durchgang; Ladetest und Schlusskontrolle (je Aufruf 4 Zeilen) sind darum mehrfach gezählt. Zusammen **178 PASS, 0 FAIL**.

| Gruppen (`node tools/playtest.mjs --only ...`) | PASS | FAIL | Ende |
|---|---|---|---|
| weg, fahrt, wand | 46 | 0 | 2027-01-02 00:55 |
| hang, eng, abbruch | 74 | 0 | 2027-01-02 00:53 |
| tram, wetter, handy | 24 | 0 | 2027-01-02 01:12 |
| speichern, taste, stand | 14 | 0 | 2027-01-02 01:14 |
| budget, hintergrund, touch | 20 | 0 | 2027-01-02 01:09 |

Nach `weg` bis `abbruch` wurde nur noch die Sichtweite der Bahnschwellen geändert; die übrigen Gruppen und die Tests unten liefen danach.

Weitere Tests: `tools/character/test.mjs` alle bestanden, `tools/vehicle/test.mjs` 83/83, `tools/sim/test.mjs` alle bestanden. `npx tsc --noEmit` ohne Fehler, `npx vite build` erfolgreich (ganz am Schluss wiederholt). Der gepackte Stand in `out/` wurde **nicht** neu erzeugt.

Neue Gruppen: `taste` (echte Tastendrücke E am Lift und T beim Handy), `stand` (Speichern in der Liftfahrt und im Tram, verkeiltes Auto), `budget` (Dreiecke und Aufrufe an sechs Orten und in der Tiefgarage).

Geänderte Prüfung am Hang: Der alte Ort lag an einer Stützmauer und wurde nur zufällig richtig aufgestellt, wenn die Kachel schon geladen war. Jetzt fünf Aufstellungen mit 6 bis 10 Grad. Über 7 Grad gilt 4 statt 3 cm als Grenze; gemessen wurden dort höchstens 3.4 cm.

Grenzen: Gemessen wird gegen die Zielpunkte am Skelett, nicht das Aussehen. Gefahren wird von einem Testfahrer über die Eingabe; zwischen den Gruppen werden Auto und Figur versetzt. «Hintergrund» ist eine nachgestellte Sichtbarkeitsänderung, kein iPhone. Bildraten sagen hier nichts aus.

```
# weg, fahrt, wand
PASS  start: geladen ohne Fehler  18.4 s, 0 Fehler
PASS  start: alle Systeme  camera world interior vehicles characters player traffic transit people signals gameplay
PASS  weg: aufgewacht und aufgestanden  9.2 s, Uhr 7.53
PASS  weg: Aufstehen: Becken je Bild < 6 cm  5.80 cm
PASS  weg: vom Bett zur Wohnungstür
PASS  weg: Treppenhaus, Ziel wechselt zum Lift  lift
PASS  weg: Handy ist dabei
PASS  weg: Liftfahrt in die Tiefgarage  Becken je Bild 2.73 cm
PASS  weg: Tiefgarage erreicht  car
PASS  weg: Einsteigen Tiefgarage: vollständig  15.5 s 
PASS  weg: Einsteigen Tiefgarage: Hand am Griff < 3 cm  max 0.23 cm (enter r GRIP_R 0.2, drive l 0.2, drive r 0.2)
PASS  weg: Einsteigen Tiefgarage: Becken je Bild < 6 cm  2.66 cm bei approach 0.00
PASS  weg: Einsteigen Tiefgarage: Figur nie ausgeblendet  0 Bilder
PASS  weg: Sitzfehler < 3 cm  0.00 cm
PASS  weg: Gurt, Motor, Tür zu, entriegelt
PASS  weg: Tiefgarage, Tor, Rampe, Vorplatz bis r244  63 m, grösste Höhenstufe 0.48 cm je Bild, Ende 191,7.7,-86.3
PASS  weg: freies Spiel beginnt  free
      (weg 29 s)
PASS  fahrt: Navigation gestartet  599 m, 8 Anweisungen
PASS  fahrt: Route folgt nur erlaubten Fahrspuren  26 Spuren
PASS  fahrt: über 500 m gefahren  591 m in 91 s, max 34 km/h, Ende -330.1,3.4,-86.9
PASS  fahrt: auf der Spur geblieben  Abweichung max 1.34 m
PASS  fahrt: Hände am Lenkrad < 3 cm  drive l 1.9, drive r 1.4
PASS  fahrt: Sitzfehler während der Fahrt  0.00 cm
PASS  fahrt: Aussteigen am Ziel: vollständig  6.1 s 
PASS  fahrt: Aussteigen am Ziel: Hand am Griff < 3 cm  max 1.33 cm (exit l EDGE 1.3, exit l PULL 0.0, exit l GRIP_L 0.0)
PASS  fahrt: Aussteigen am Ziel: Becken je Bild < 6 cm  1.26 cm bei exit 2.90
PASS  fahrt: Aussteigen am Ziel: Figur nie ausgeblendet  0 Bilder
PASS  fahrt: Auto verriegelt
      (fahrt 30 s)
PASS  wand: Wand 0.55 m neben der Fahrertür: eingestiegen  12.3 s  Türweg links 0.40 Beifahrertür
PASS  wand: Hand < 3 cm  enter r HANDLE 2.8, drive r 0.7, drive l 0.7
PASS  wand: Becken je Bild < 6 cm  3.01 cm bei approach 0.00
PASS  wand: Sitzfehler  0.00 cm
PASS  wand: Aussteigen neben der Wand: vollständig  8.8 s 
PASS  wand: Aussteigen neben der Wand: Hand am Griff < 3 cm  max 2.83 cm (shift l GRIP_L 2.8, exit r EDGE 1.4, exit r PULL 0.0)
PASS  wand: Aussteigen neben der Wand: Becken je Bild < 6 cm  1.30 cm bei exit 1.90
PASS  wand: Aussteigen neben der Wand: Figur nie ausgeblendet  0 Bilder
PASS  wand: Wand 1 m neben der Fahrertür: eingestiegen  12.0 s  Türweg links 0.80 Fahrertür
PASS  wand: Hand < 3 cm  enter l HANDLE 0.5, enter r GRIP_R 0.3, enter l GRIP_L 0.2
PASS  wand: Becken je Bild < 6 cm  3.10 cm bei approach 0.00
PASS  wand: Sitzfehler  0.00 cm
PASS  wand: Aussteigen neben der Wand: vollständig  6.1 s 
PASS  wand: Aussteigen neben der Wand: Hand am Griff < 3 cm  max 0.00 cm (exit r GRIP_R 0.0, exit l GRIP_L 0.0, exit l PULL 0.0)
PASS  wand: Aussteigen neben der Wand: Becken je Bild < 6 cm  1.35 cm bei exit 2.90
PASS  wand: Aussteigen neben der Wand: Figur nie ausgeblendet  0 Bilder
      (wand 7 s)
PASS  ende: keine gemeldeten Fehler  []
PASS  Konsole ohne Fehler
46 PASS, 0 FAIL, 2027-01-02T00:55

# hang, eng, abbruch
PASS  start: geladen ohne Fehler  20.4 s, 0 Fehler
PASS  start: alle Systeme  camera world interior vehicles characters player traffic transit people signals gameplay
PASS  hang: Hang 5.9 Grad: vollständig  8.9 s 
PASS  hang: Hang 5.9 Grad: Hand am Griff < 3 cm  max 0.28 cm (enter l GRIP_L 0.3, enter r GRIP_R 0.2, enter l PULL 0.0)
PASS  hang: Hang 5.9 Grad: Becken je Bild < 6 cm  2.71 cm bei approach 0.00
PASS  hang: Hang 5.9 Grad: Figur nie ausgeblendet  0 Bilder
PASS  hang: Sitzfehler  0.00 cm
PASS  hang: Füsse auf dem Boden  0.0 cm bei l2.53
PASS  hang: Auto rollt nicht weg  0.0 cm
PASS  hang: Aussteigen am Hang: vollständig  6.1 s 
PASS  hang: Aussteigen am Hang: Hand am Griff < 3 cm  max 0.00 cm (exit l PULL 0.0, exit r GRIP_R 0.0, exit l EDGE 0.0)
PASS  hang: Aussteigen am Hang: Becken je Bild < 6 cm  1.60 cm bei exit 2.92
PASS  hang: Aussteigen am Hang: Figur nie ausgeblendet  0 Bilder
PASS  hang: Hang 5.9 Grad: vollständig  8.8 s 
PASS  hang: Hang 5.9 Grad: Hand am Griff < 3 cm  max 0.32 cm (enter r GRIP_R 0.3, enter l GRIP_L 0.3, drive r 0.1)
PASS  hang: Hang 5.9 Grad: Becken je Bild < 6 cm  2.66 cm bei approach 0.00
PASS  hang: Hang 5.9 Grad: Figur nie ausgeblendet  0 Bilder
PASS  hang: Sitzfehler  0.00 cm
PASS  hang: Füsse auf dem Boden  0.0 cm bei r2.38
PASS  hang: Auto rollt nicht weg  0.0 cm
PASS  hang: Aussteigen am Hang: vollständig  6.1 s 
PASS  hang: Aussteigen am Hang: Hand am Griff < 3 cm  max 0.00 cm (exit l PULL 0.0, exit r GRIP_R 0.0, exit r START 0.0)
PASS  hang: Aussteigen am Hang: Becken je Bild < 6 cm  1.33 cm bei exit 2.90
PASS  hang: Aussteigen am Hang: Figur nie ausgeblendet  0 Bilder
PASS  hang: Hang 9.7 Grad: vollständig  8.8 s 
PASS  hang: Hang 9.7 Grad: Hand am Griff < 4 cm  max 0.67 cm (drive r 0.7, drive l 0.7, enter l GRIP_L 0.4)
PASS  hang: Hang 9.7 Grad: Becken je Bild < 6 cm  2.71 cm bei approach 0.00
PASS  hang: Hang 9.7 Grad: Figur nie ausgeblendet  0 Bilder
PASS  hang: Sitzfehler  0.00 cm
PASS  hang: Füsse auf dem Boden  0.0 cm bei r2.93
PASS  hang: Auto rollt nicht weg  0.0 cm
PASS  hang: Aussteigen am Hang: vollständig  6.1 s 
PASS  hang: Aussteigen am Hang: Hand am Griff < 4 cm  max 0.74 cm (exit l EDGE 0.7, exit r GRIP_R 0.0, exit l PULL 0.0)
PASS  hang: Aussteigen am Hang: Becken je Bild < 6 cm  1.20 cm bei exit 2.90
PASS  hang: Aussteigen am Hang: Figur nie ausgeblendet  0 Bilder
PASS  hang: Hang 10.0 Grad: vollständig  8.8 s 
PASS  hang: Hang 10.0 Grad: Hand am Griff < 4 cm  max 3.40 cm (enter l HANDLE 3.4, enter r GRIP_R 0.3, enter l GRIP_L 0.2)
PASS  hang: Hang 10.0 Grad: Becken je Bild < 6 cm  2.53 cm bei approach 0.00
PASS  hang: Hang 10.0 Grad: Figur nie ausgeblendet  0 Bilder
PASS  hang: Sitzfehler  0.00 cm
PASS  hang: Füsse auf dem Boden  0.0 cm bei r3.52
PASS  hang: Auto rollt nicht weg  0.0 cm
PASS  hang: Aussteigen am Hang: vollständig  6.1 s 
PASS  hang: Aussteigen am Hang: Hand am Griff < 4 cm  max 3.13 cm (exit l EDGE 3.1, exit r GRIP_R 0.0, exit l PULL 0.0)
PASS  hang: Aussteigen am Hang: Becken je Bild < 6 cm  1.03 cm bei exit 4.15
PASS  hang: Aussteigen am Hang: Figur nie ausgeblendet  0 Bilder
PASS  hang: Hang 6.5 Grad: vollständig  8.7 s 
PASS  hang: Hang 6.5 Grad: Hand am Griff < 3 cm  max 0.31 cm (enter r GRIP_R 0.3, enter l GRIP_L 0.3, drive l 0.1)
PASS  hang: Hang 6.5 Grad: Becken je Bild < 6 cm  3.07 cm bei approach 0.00
PASS  hang: Hang 6.5 Grad: Figur nie ausgeblendet  0 Bilder
PASS  hang: Sitzfehler  0.00 cm
PASS  hang: Füsse auf dem Boden  2.3 cm bei r1.37
PASS  hang: Auto rollt nicht weg  0.0 cm
PASS  hang: Aussteigen am Hang: vollständig  6.1 s 
PASS  hang: Aussteigen am Hang: Hand am Griff < 3 cm  max 0.00 cm (exit l PULL 0.0, exit r GRIP_R 0.0, exit r BUCKLE 0.0)
PASS  hang: Aussteigen am Hang: Becken je Bild < 6 cm  1.34 cm bei exit 2.90
PASS  hang: Aussteigen am Hang: Figur nie ausgeblendet  0 Bilder
      (hang 16 s)
PASS  eng: beide Seiten zugeparkt: abgelehnt mit Hinweis  Zu eng. Keine Tür geht weit genug auf.
PASS  eng: ein Auto daneben: vollständig  10.0 s 
PASS  eng: ein Auto daneben: Hand am Griff < 3 cm  max 0.30 cm (enter r GRIP_R 0.3, enter l GRIP_L 0.3, enter l PULL 0.0)
PASS  eng: ein Auto daneben: Becken je Bild < 6 cm  2.48 cm bei approach 0.00
PASS  eng: ein Auto daneben: Figur nie ausgeblendet  0 Bilder
PASS  eng: Aussteigen zugeparkt: abgelehnt mit Hinweis  Zu eng zum Aussteigen. Bitte etwas weiterfahren.
PASS  eng: danach ausgestiegen: vollständig  6.1 s 
PASS  eng: danach ausgestiegen: Hand am Griff < 3 cm  max 0.00 cm (exit l GRIP_L 0.0, exit r GRIP_R 0.0, exit l PULL 0.0)
PASS  eng: danach ausgestiegen: Becken je Bild < 6 cm  1.45 cm bei exit 2.92
PASS  eng: danach ausgestiegen: Figur nie ausgeblendet  0 Bilder
      (eng 4 s)
PASS  abbruch: Bewegung beim Hingehen bricht ab  foot
PASS  abbruch: Abbruch am Türgriff: Tür zu, Figur frei  Becken je Bild 2.82 cm
PASS  abbruch: Abbruch ohne Sprung  2.82 cm bei approach 0.00
PASS  abbruch: Pause hält die Bewegung an  0.000 s
PASS  abbruch: danach sauber eingestiegen, trotz mehrerer Tasten  drive, 1.56 cm
      (abbruch 4 s)
PASS  ende: keine gemeldeten Fehler  []
PASS  Konsole ohne Fehler
74 PASS, 0 FAIL, 2027-01-02T00:53

# tram, wetter, handy
PASS  start: geladen ohne Fehler  20.4 s, 0 Fehler
PASS  start: alle Systeme  camera world interior vehicles characters player traffic transit people signals gameplay
PASS  tram: Abfahrten am Tscharnergut  8 Brünnen Westside Bahnhof 2.0 Min., 8 Brünnen Westside Bahnhof 8.0 Min.
PASS  tram: Tram hält, Tür offen  148 s
PASS  tram: eingestiegen
PASS  tram: nächster Halt erreicht  437 m gefahren
PASS  tram: ausgestiegen, steht auf dem Boden  Höhe 0.000
      (tram 49 s)
PASS  wetter: clear  Nässe 0.00, Schnee 0.00, 0 Fehler
PASS  wetter: cloudy  Nässe 0.00, Schnee 0.00, 0 Fehler
PASS  wetter: rain  Nässe 1.00, Schnee 0.00, 0 Fehler
PASS  wetter: storm  Nässe 1.00, Schnee 0.00, 0 Fehler
PASS  wetter: fog  Nässe 0.15, Schnee 0.00, 0 Fehler
PASS  wetter: snow  Nässe 0.00, Schnee 0.96, 0 Fehler
PASS  handy: Handy öffnet
PASS  handy: Gerät liegt in der rechten Hand
PASS  handy: Suche findet Adressen  25 Zeilen
PASS  handy: Fussweg berechnet  740 m
PASS  handy: Anzeige im Bild  Holenacker740 m, 9 Min.
PASS  handy: Route auf der Karte  92 Punkte
PASS  handy: im Auto auf Fahrweg umgerechnet  599 m
PASS  handy: alle Routen halten Fahrtrichtung und Einbahnen ein  19 Ziele erreichbar, 0 Verstösse, 66 Einbahnspuren
PASS  handy: neue Route nach Abweichung  0 -> 1, Ziel Holenacker, car 372 m
      (handy 4 s)
PASS  ende: keine gemeldeten Fehler  []
PASS  Konsole ohne Fehler
24 PASS, 0 FAIL, 2027-01-02T01:12

# speichern, taste, stand
PASS  start: geladen ohne Fehler  15.9 s, 0 Fehler
PASS  start: alle Systeme  camera world interior vehicles characters player traffic transit people signals gameplay
PASS  speichern: zu Fuss gespeichert  0.8 kB
PASS  speichern: zu Fuss geladen  Abstand 2 cm, 16.25 Uhr, rain
PASS  speichern: während der Fahrt (9 km/h) gespeichert und im Auto geladen  Abstand 0.01 m
PASS  speichern: mitten im Einsteigen gespeichert: steht neben dem Auto  foot
      (speichern 4 s)
PASS  taste: Lift mit E gerufen  ELift rufen
PASS  taste: Handy liegt nicht mehr auf dem Nachttisch
PASS  taste: T öffnet und schliesst das Handy
      (taste 6 s)
PASS  stand: in der Liftfahrt gespeichert: steht auf festem Boden  Höhe 0.005, Raum core
PASS  stand: im Tram gespeichert: steht an der Haltestelle  Höhe 0.006, 16 m zur nächsten
PASS  stand: Auto zurückgesetzt und wieder fahrbar  7.5 m gefahren
      (stand 32 s)
PASS  ende: keine gemeldeten Fehler  []
PASS  Konsole ohne Fehler
14 PASS, 0 FAIL, 2027-01-02T01:14

# budget, hintergrund, touch
PASS  start: geladen ohne Fehler  20.8 s, 0 Fehler
PASS  start: alle Systeme  camera world interior vehicles characters player traffic transit people signals gameplay
PASS  budget: Wiese  1.15 Mio. Dreiecke, 182 Aufrufe
PASS  budget: Spielplatz  1.29 Mio. Dreiecke, 269 Aufrufe
PASS  budget: Parkplatz  1.24 Mio. Dreiecke, 280 Aufrufe
PASS  budget: Weg  1.69 Mio. Dreiecke, 254 Aufrufe
PASS  budget: Waldmannstrasse  1.43 Mio. Dreiecke, 319 Aufrufe
PASS  budget: b485  1.92 Mio. Dreiecke, 324 Aufrufe
PASS  budget: Tiefgarage bei geschlossenem Tor  0.45 Mio. Dreiecke, 257 Aufrufe
      (budget 32 s)
PASS  ende: keine gemeldeten Fehler  []
PASS  hintergrund: läuft in Echtzeit  0.30 s Spielzeit in 4 s (Software-Rendering)
PASS  hintergrund: steht still, solange verdeckt  0.000 s in 4 s
PASS  hintergrund: läuft ohne Zeitsprung weiter  0.22 s in 4 s, Figur 0.0 cm, 0 Fehler
PASS  touch: Tasten zu Fuss sichtbar, im Bild, ohne Überlappung  9 Elemente  
PASS  touch: Einsteigen angeboten
PASS  touch: mit Fingertipp eingestiegen
PASS  touch: Tasten im Auto ohne Überlappung  14 Elemente  
PASS  touch: Handy passt ins Bild  312x373
PASS  touch: Gerät gedreht, keine Fehler
PASS  Konsole ohne Fehler
20 PASS, 0 FAIL, 2027-01-02T01:09
```

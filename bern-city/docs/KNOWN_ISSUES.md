# Bekannte Mängel
Stand 2.1.2027: Hauptfassung (Ein- und Aussteigen, Figuren, Fahrzeuge, Handy, Navigation) und Telefonfassung (Zwischenspeicher, Pakete, neue Texturen, Wahrzeichen) sind zusammengeführt. Leistung, Ein- und Aussteigen und die Abläufe im Spieltest sind am gemeinsamen Stand geprüft, die übrigen Punkte stammen aus beiden Fassungen und sind **nicht neu geprüft**. Danach gab es zwei unabhängige Durchsichten (Spielen, Aussehen); was davon behoben ist, steht in `PROGRESS.md`, was offen ist, hier. Was vorher behoben wurde, steht in `handoff/fixes.md`.

## Wichtig
- Bildrate, Wärme und Speichergrenze auf einem echten iPhone sind nicht gemessen. Gezählt sind nur Aufrufe, Dreiecke, Texturen und Download (`PERFORMANCE_REPORT.md`). Auf dem Gerät: Pause, Grafik, «Leistung anzeigen».
- Safari selbst ist nicht geprüft. Getestet ist Chromium mit Telefon-Fenster und Berührungen.
- Nie von einem Menschen am Stück gespielt; Steuergefühl, Ton und Bewegung wurden nur mit Messwerten und Standbildern beurteilt.
- Ortstypische Einzelheiten fehlen; Fassadenteilung, Farben, Beschriftungen und Möblierung sind typisch, nicht abgenommen.

## Leistung
- Gesamter Download rund 73 MB, also über dem Ziel von 60 MB. Bis zum Start rund 44 MB, der Rest kommt im Hintergrund; die 14 Passanten machen 18 MB aus.
- Kollisionsnetze der Kacheln entstehen jetzt in kleinen Stücken (`groundColliders`). Mit fünffach gebremster CPU dauert der längste Halt noch 25 bis 50 ms statt 100 bis 148 ms. Auf einem iPhone nicht gemessen.
- Nahe an der Grenze: Flur und Treppenhaus. In der letzten Messung aus der Sicht der Figur 1.36 Mio. Dreiecke und 327 Aufrufe im Flur; direkt nach einem Sprung mit einer frei gesetzten Testkamera an der Wohnungstür einmal 1.53 Mio., also über 1.5. Im Spiel selbst wurde das nicht gesehen, ist aber nicht für jede Blickrichtung ausgeschlossen. Mehr Einrichtung passt dort nicht ohne Gegenmassnahme.
- JavaScript-Speicher 430 bis 485 MB, für ein iPhone viel.

## Spiel
- Ton: Nur die Vögel sind echte Aufnahmen (Amsel, Spatz). Verkehrsrauschen, Wind, Schritte, Motor, Tram und Lift sind berechnet und klingen auch so. Häufigkeit und Pegel der Vögel sind gerechnet, nicht angehört.
- Auf der Telefonstufe ist das Quartier fast menschenleer: um 9.30 Uhr 3 bis 10 Personen im ganzen Gebiet (`npcs` in `src/core/quality.ts`, Faktor in `src/sim/hub.ts`). Die Grafik hätte Platz für mehr.
- Nur der eigene Kombi lässt sich benutzen. In Lieferwagen und Limousine passen die Handpositionen nicht.
- Geld, Bank, Kontakte, Anrufe, Nachrichten, Galerie, Kalender und Immobilien fehlen ganz.
- Navigation mit dem Auto nur innerhalb des Quartiers. Bahnhof und Europaplatz sind nicht gebaut; einige Ziele sind nur zu Fuss erreichbar.
- Die Figur schläft im Schlafanzug unter der Decke und behält ihn an, bis am Schrank Kleider gewählt werden. Der Schlafanzug ist die umgefärbte, geglättete Alltagskleidung mit einfarbigen Hausschuhen; der Schnitt (Jacke mit Kragen) bleibt derselbe.
- In engen Parkfeldern zeigt das Spiel zuerst die Sicht vom Fahrersitz und wechselt nach hinten, sobald dort gut 5 m frei sind. Die Taste für die Kamera geht immer.
- Im ersten Moment des Einsteigens bleibt der Steuerknüppel sichtbar: wer ihn bewegt, bricht ab.
- Im Tram gespeichert heisst beim Laden: Start an der nächsten Haltestelle. Mitten im Einsteigen gespeichert: Start neben dem Auto.
- Fehlt eine Kachel der Stadt noch, hält das Spiel an («Umgebung wird geladen»), statt ins Leere zu laufen.
- Der Zaun an der Tramlinie hält jetzt auf (610 dünne Wände im ganzen Gebiet). Geprüft ist die Stelle beim Startplatz. Dass nirgends ein Durchgang versperrt ist, ist nicht geprüft.
- Autotüren, Fahrgäste und Verkehr sind in dieser Runde nicht erneut einzeln geprüft.

## Ein- und Aussteigen
- Auf steilem Grund (10 Grad, Auto seitlich geneigt) bleibt die Hand bis 3.3 cm vom Türgriff entfernt. Bis 6.5 Grad sind es unter 1 cm.
- Ganz am Ende des Aussteigens rücken die Füsse um 2 bis 8 cm nach; kann als kleines Rutschen sichtbar sein.
- Der Beckengurt hat über den Oberschenkeln eine leicht gezackte Kante.
- Bei sehr schnellem Lenken rutscht der Kranz kurz durch die Hand, die warten muss.
- In der Tiefgarage verdeckt beim Schliessen der Tür kurz ein Pfeiler einen Teil des Autos.

## Bild
- Am Strassenrand liegt stellenweise ein unscharfer grüner Saum von Gras über dem Asphalt.
- Im Treppenhaus sind an Türrahmen und Treppenkanten noch einzelne helle Punkte zu sehen. Die Punktreihen quer durch die Zimmer sind weg: Ursache waren millimeterschmale Kanten der Hausaussenseite. Ob sie auf einem iPhone je vorkamen, ist unbekannt.
- Im Untergeschoss liegt unter einer Türe ein zu heller Streifen am Boden (falsch gebackenes Licht).
- Regen: Nasser Belag spiegelt auf dem Telefon nur den Himmel, Pfützen wirken flach grau.
- Nachts sind Rasen und Unterseiten von Vordächern ohne Laterne sehr dunkel.
- Figuren sind seit dem 2.1.2027 Microsoft-Rocketbox-Figuren mit aufgenommenem Gang. Offen: nur 14 verschiedene Passanten, Haare der Passanten aus wenigen flachen Strähnen (die Spielfigur hat seit dem 2.1.2027 eine Frisur aus 1300 einzelnen Strähnen; gegen den Himmel wirkt ihr Umriss aus der Nähe noch gezackt), Mimik klein, Stoff bewegt sich nicht.
- Am Rand der Motorhaube und am Rücklicht flimmern aus der Nähe einzelne Bildpunkte.
- Der blühende Strauch beim Wasserspiel aus der Telefonfassung fehlt; dort wachsen jetzt Schwertlilien wie auf dem Foto.
- Dächer der Reihenhäuser sind graubraun. Das ist der Wert aus dem Luftbild, nicht das Ziegelrot der früheren Fassung.
- Nach einem Sprung direkt in die Wohnung (nur in Tests) ist das erste Bild falsch beleuchtet, bis die Spiegelkarte des Raums fertig ist. Beim Gang durch das Treppenhaus wurde es nicht beobachtet.
- Die Spielgrafik ist deutlich als Computerbild erkennbar. Auf dem Telefon wirkt Laub aus der Nähe (unter etwa 5 m) grossblättrig und unscharf, ferne Bäume wie gemalte Scheiben.
- Die Westseiten der Scheibenhäuser sind um Mittag im Schatten grau-blau mit feinen senkrechten Streifen. In der Sonne sind sie hell und glatt. Fotos zeigen sie in der Sonne.
- Glas der Wartehallen: Das Stadtmaterial kann nicht durchsichtig sein. Gezeigt werden Kanten und Vogelschutzstreifen, keine Spiegelung.
- Autos ab etwa 9 m haben hinten ein leeres weisses Schild.
- Nähert man sich einer Fichte sehr stark, wirken die Äste als dunkle Flächen.
- Die Spiegel in Lift, Bad und Auto zeigen auf der Stufe «Leistung» (Telefon) kein Spiegelbild, sondern Metall. Echte Spiegelbilder gibt es ab «Ausgewogen».
- Lichtlecks an den Balkonbändern am Abend: gemeldet, in den neuen Abendbildern nicht gesehen, aber nicht gezielt behoben.
- Ladenfronten: Hinter dem Glas sind Regale und Theke nur als flaches Bild gemalt, Waren und Beschriftung sind erfunden.
- Kleiderschrank: gefärbt werden Jacke, Hose und Schuhe; der Schnitt bleibt bei allen Kleidern gleich.
- Bäume: aus nächster Nähe (unter 2 m) sind die Blätter als Flächen erkennbar; kahle Bäume im Winter haben wenig feine Zweige. Das Überblenden der Stufen wurde nur im Code geändert, nicht in Bewegung angesehen.
- Nacht: unbeleuchtete Fenster mit Vorhang bleiben hellgrau, Lichtkegel der Laternen sind klein. Auf Gras gibt es bei Regen keine Pfützen.
- Auto: Fugen sind leicht gewellt. Das schwarze Stück an der A-Säule im Cockpit ist entfernt.
- Wohnung: Punkte an den Schrankfronten und Raster im Parkett sind in den neuen Testbildern weg. Übrig sind einzelne: eine Reihe heller Punkte an der Wand neben dem Bücherregal, wenige blaue am Saum eines Mantels. Vermutlich scheinen dort Kanten verdeckter Teile durch; nicht geklärt, auch nicht, ob sie auf dem Gerät vorkommen.
- Die Sonnenkante auf dem Läufer im Flur ist weich, hat aber einen kleinen Absatz. Er kommt von zwei Teilen des Fensters.
- Tiefgarage: ein kleines schwarzes Täfelchen an der Wand hinter Platz 5 (falsch gebackenes Licht). Bei offener Tür zum Treppenhaus wurden in einem Testbild weit entfernte Autos noch zu hell.
- Die Karte zeigt beim grossen Spielplatz noch die alte Belagsfläche.
- Egoperspektive zu Fuss: in einem frühen Testbild ragte die eigene Schulter gross ins Bild. Ursache ungeklärt, nicht wieder aufgetreten.
- Schmaler Keil ohne Asphalt oben links an der Garagenrampe (von `interior` gemeldet, nicht behoben).
- Einige Masten und Bäume standen in Fahrspuren; `tools/city/clear_lanes.mjs` rückt sie bis 2.2 m weg oder entfernt sie. Diese stehen also nicht mehr genau am Ort der Daten.

## Lage und Masse, die angenommen sind
- Drei Fahnenmasten am Hauptweg: Zahl und Höhe nach Foto, der genaue Platz ist geschätzt.
- Hecke am Hauptweg: Höhe 1.7 m nach Foto, Verlauf nach Luftbild, um etwa 1 m an den Wegrand des Spiels angepasst.
- Glockenturm: Farbe der dritten Sechsecktafel ist auf keinem Foto zu sehen, sie ist gleich wie die erste. Masse von Kugel, Stern und Glocken sind aus Fotos geschätzt.
- Turm mit Rutsche und drei Bänke auf dem Spielplatz: Art nach Fotos und Luftbild, genaue Stellung angenommen. Der Turm steht jetzt in der Sandecke.
- Wartehallen: sechs standen quer über Gehwegen und sind um 1 bis 6 m verschoben (`tools/city/fix_shelters.py`).
- Schwertlilien am Wasserspiel: Ort und Art nach Foto, Zahl und Blüte frei; sie blühen das ganze Jahr.
- Veloständer hinter dem Wasserspiel: Umriss aus dem Gebäudedatensatz, Zahl der Velos frei.

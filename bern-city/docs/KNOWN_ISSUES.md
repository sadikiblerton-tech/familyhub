# Bekannte Mängel
Stand 2.1.2027, nach dem Paket `fixes`. Was dabei behoben wurde, steht in `handoff/fixes.md`.

## Wichtig
- Bildrate und Speicher auf dem iPhone sind nicht gemessen. Zuletzt gezählt (Voreinstellung `performance`): draussen an sechs Orten 1.15 bis 1.92 Mio. Dreiecke, in der Wohnung 1.6 bis 2.1 Mio. (Küche am meisten). Das ursprüngliche Ziel von 1.5 Mio. ist an mehreren Orten überschritten.
- Texturen der Materialien rund 168 MB (ohne gemeinsame Texturen und Bildpuffer). Das Verkleinern der JPG-Bilder auf Handys hat diesen Wert praktisch nicht verändert.
- Nie von einem Menschen am Stück gespielt; Steuergefühl, Ton und Bewegung wurden nur mit Messwerten und Standbildern beurteilt.
- Ortstypische Einzelheiten fehlen; Fassadenteilung, Farben, Beschriftungen und Möblierung sind typisch, nicht abgenommen.

## Spiel
- Nur der eigene Kombi lässt sich benutzen. In Lieferwagen und Limousine passen die Handpositionen nicht.
- Geld, Bank, Kontakte, Anrufe, Nachrichten, Galerie, Kalender und Immobilien fehlen ganz.
- Navigation mit dem Auto nur innerhalb des Quartiers. Bahnhof und Europaplatz sind nicht gebaut; einige Ziele sind nur zu Fuss erreichbar.
- Die Figur schläft in Strassenkleidung und Schuhen, auf statt unter der Decke.
- Im Tram gespeichert heisst beim Laden: Start an der nächsten Haltestelle. Mitten im Einsteigen gespeichert: Start neben dem Auto.
- Fehlt eine Kachel der Stadt noch, hält das Spiel an («Umgebung wird geladen»), statt ins Leere zu laufen.

## Ein- und Aussteigen
- Auf steilem Grund (10 Grad, Auto seitlich geneigt) bleibt die Hand bis 3.4 cm vom Türgriff entfernt. Bis 6.5 Grad sind es unter 1 cm.
- Ganz am Ende des Aussteigens rücken die Füsse um 2 bis 8 cm nach; kann als kleines Rutschen sichtbar sein.
- Der Beckengurt hat über den Oberschenkeln eine leicht gezackte Kante.
- Bei sehr schnellem Lenken rutscht der Kranz kurz durch die Hand, die warten muss.
- In der Tiefgarage verdeckt beim Schliessen der Tür kurz ein Pfeiler einen Teil des Autos.

## Bild
- Figuren: Haare sind aus der Nähe als Streifen erkennbar, Jackenkragen stehen etwas ab, Brauen und Augenpartie wirken streng.
- Bäume: aus nächster Nähe (unter 2 m) sind die Blätter als Flächen erkennbar; kahle Bäume im Winter haben wenig feine Zweige. Das Überblenden der Stufen wurde nur im Code geändert, nicht in Bewegung angesehen.
- Nacht: unbeleuchtete Fenster mit Vorhang bleiben hellgrau, Lichtkegel der Laternen sind klein. Auf Gras gibt es bei Regen keine Pfützen.
- Auto: Fugen sind leicht gewellt. Im Cockpit sitzt an der A-Säule vorne noch ein kantiges schwarzes Stück, die Zierleiste am Fenster ist unten leicht verdreht.
- Wohnung: feine helle Punkte an Schrankfronten und Kanten von Öffnungen; Sonnenkante auf dem Läufer im Flur gestuft; Raster im Parkett aus der Nähe.
- Tiefgarage: ein kleines schwarzes Täfelchen an der Wand hinter Platz 5 (falsch gebackenes Licht). Bei offener Tür zum Treppenhaus wurden in einem Testbild weit entfernte Autos noch zu hell.
- Der Startblick im Schlafzimmer zeigt viel Schrank.
- Die Karte zeigt beim grossen Spielplatz noch die alte Belagsfläche.
- Egoperspektive zu Fuss: in einem frühen Testbild ragte die eigene Schulter gross ins Bild. Ursache ungeklärt, nicht wieder aufgetreten.
- Schmaler Keil ohne Asphalt oben links an der Garagenrampe (von `interior` gemeldet, nicht behoben).
- Einige Masten und Bäume standen in Fahrspuren; `tools/city/clear_lanes.mjs` rückt sie bis 2.2 m weg oder entfernt sie. Diese stehen also nicht mehr genau am Ort der Daten.

# Geodaten: Quellen, Stand, Genauigkeit, Lizenz

Alle Rohdaten liegen in `raw/` (nicht im Git). Bezugssystem LV95 (EPSG:2056), Höhen LN02. Abgerufen am 2027-01-01.

| Datensatz | Stand | Genauigkeit laut Hersteller | Verwendung | Bezug |
|---|---|---|---|---|
| swissALTI3D 0.5 m | Ausgabe 2025 (STAC 2025-08-27) | ca. 0.3 m unterhalb 2000 m | `terrain.bin` (1 m), `terrain_lo.bin` (5 m) | `data.geo.admin.ch/ch.swisstopo.swissalti3d` |
| swissALTI3D 2 m | Ausgaben 2025 und 2021, je Kachel die neuste | wie oben | `far.bin`, auf 20 m reduziert, 20 × 20 km | wie oben |
| swissSURFACE3D Punktwolke | 2023 (STAC 2024-04-29), 4 Kacheln | ca. 0.2 m Lage, 0.1 m Höhe | Bäume, Belag (NIR-Intensität), Randsteine, parkierte Autos | `…/ch.swisstopo.swisssurface3d` |
| swissSURFACE3D Raster 0.5 m | 2023 (STAC 2024-05-27) | wie Punktwolke | Brückenhöhen | `…/ch.swisstopo.swisssurface3d-raster` |
| swissBUILDINGS3D 3.0 Beta | Objekte erfasst 2021, geändert 2023-07 | ca. 0.3 bis 0.5 m | `buildings.json`, `building_shells.glb` | `…/ch.swisstopo.swissbuildings3d_3_0` |
| SWISSIMAGE 10 cm | 2024 (STAC 2024-12-12), Frühlingsflug | ca. 0.15 m am Boden; kein True-Ortho | `ortho/*`, Bodenfarben, Parkfelder | `…/ch.swisstopo.swissimage-dop10` |
| Amtliches Verzeichnis der Gebäudeadressen | 2027-01-01 | Punkt je Eingang | Adressen, EGID, Hauseingänge | `…/ch.swisstopo.amtliches-gebaeudeadressverzeichnis` |
| Haltestellen öV (BAV) | 2026-12-27 | – | Haltestellennamen, DiDok-Nummern | `…/ch.bav.haltestellen-oev` |
| OpenStreetMap | API-Auszug 2027-01-01, letzte Änderung darin 01:03 UTC | uneinheitlich, am Bestand gemessen siehe unten | Strassen, Wege, Gleise, Signale, Übergänge, Namen, Möblierung, Stockwerke | `api.openstreetmap.org` |

Die Herstellerangaben sind aus Kenntnis der Produktbeschriebe notiert und wurden hier nicht nachgelesen. Gemessen wurden nur die Werte im nächsten Abschnitt.

## Gemessen (`tools/geo/validate.py`)

- Terrain gegen swissALTI3D ausserhalb der Gebäude: RMS 0.04 m. Gegen die LiDAR-Bodenpunkte 2023: Versatz 0.005 m, RMS 0.08 m.
- Gebäudeumrisse gegen OSM (288 eindeutig zugeordnete Gebäude): Median der Schwerpunktdistanz 0.04 m, 95 % unter 0.76 m, kein systematischer Versatz. Viele OSM-Umrisse dürften selbst aus amtlichen Daten stammen; der Vergleich ist deshalb nur bedingt unabhängig.
- Gebäudeumrisse gegen LiDAR-Gebäudepunkte: beste Übereinstimmung bei Verschiebung 0 (Raster 0.5 m).

## Lizenz und Pflichtangaben

- swisstopo und BAV: Open Government Data, freie Nutzung auch kommerziell, Quellenangabe Pflicht: **© swisstopo**, **© BAV**.
- OpenStreetMap: ODbL 1.0, Pflichtangabe **© OpenStreetMap-Mitwirkende** mit Verweis auf openstreetmap.org/copyright. Aus OSM abgeleitete Datenbanken (`roads.json`, `entrances.json`, `furniture.json`, `landcover.json`, teils `buildings.json` und `trees.json`) stehen bei Weitergabe ebenfalls unter ODbL.
- Text für den Abspann: `© swisstopo · © BAV · © OpenStreetMap-Mitwirkende (ODbL)`; im Manifest unter `attribution`.
- Das Adressverzeichnis enthält Gebäudeadressen, keine Personendaten.

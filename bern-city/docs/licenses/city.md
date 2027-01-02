# Lizenzen: Stadt, Umgebung, Vegetation

| Bestandteil | Quelle | Bedingung | Verwendung |
|---|---|---|---|
| swissBUILDINGS3D 3.0, swissSURFACE3D (LiDAR), swissALTI3D, SWISSIMAGE | Bundesamt für Landestopografie swisstopo | frei nutzbar, Quellenangabe «© swisstopo» Pflicht | Umrisse, Höhen, Dächer, Gelände, Abgleich der Farben |
| DHM25 / DHM200 | Bundesamt für Landestopografie swisstopo | wie oben | Hügel, Alpenpanorama |
| OpenStreetMap | OpenStreetMap-Mitwirkende | ODbL 1.0, Namensnennung «© OpenStreetMap-Mitwirkende» | Strassen, Wege, Bäume, Möblierung |
| Texturen, Schilder, Plakate, Innenraumbilder, Blätter, alle 3D-Modelle | selbst erzeugt in `tools/city` | Projekt | alles andere |
| `meshoptimizer`, `@gltf-transform` | npm | MIT | Vereinfachung, Kompression |
| numpy, scipy, shapely, OpenCV, Pillow, laspy, mapbox_earcut, Blender (`bpy`) | PyPI, nur beim Bauen | BSD/MIT/Apache/HPND, Blender GPL (Programm, nicht das Ergebnis) | Aufbereitung |

Weitere Einzelheiten zu den Geodaten: `docs/GEODATA_SOURCES.md`. Plakate und Ladenschilder sind erfunden, keine echten Marken.

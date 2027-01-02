# Herkunft der Inhalte: interior

- **Modelle, Texturen, Lightmaps, Klangzuordnung**: vollständig selbst erzeugt mit `tools/interior/*.py` (numpy, Blender/bpy 5.3.1 mit Cycles). Keine fremden Modelle, Fotos oder Scans.
- **Bilder an den Wänden, Buchrücken, Bildschirm, Schilder**: selbst gezeichnet (`tools/interior/textures.py`). Keine Marken, keine echten Titel.
- **Schrift in Schildern, Display und Buchrücken**: Inter (SIL Open Font License 1.1).
- **Masse des Gebäudes**: aus den bereits vorhandenen Geodaten des Projekts (siehe `docs/handoff/geo.md`); Grundriss der Wohnung frei entworfen, kein realer Wohnungsplan.
- **Werkzeuge** (nicht ausgeliefert): Blender/bpy (GPL), pyoidn / Intel Open Image Denoise (Apache 2.0), glTF-Transform und meshoptimizer (MIT), KTX2/Basis-Encoder (Apache 2.0).

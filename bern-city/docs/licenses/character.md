# Lizenzen: Figuren und Animation

| Bestandteil | Quelle | Lizenz | Verwendung |
|---|---|---|---|
| Alle Figuren (Spieler und 14 Passanten), Texturen, Gesichtsausdruecke | Microsoft Rocketbox Avatar Library, github.com/microsoft/Microsoft-Rocketbox | MIT, (c) 2020 Microsoft, Text in `rocketbox-LICENSE.md` | umgebaut mit `tools/character/rocketbox.py` |
| Gehen, Joggen, Rennen, Sprint, Stehen (Mann und Frau) | dieselbe Sammlung, aufgenommene Bewegungen | MIT | umgerechnet mit `tools/character/mocap.py` |
| Uebrige Bewegungen (Treppe, Sitzen, Telefon, Fahren, Tueren usw.) | selbst erzeugt, `tools/character/anim.py` | Projekt | |
| Masse des Grundskeletts | MakeHuman MPFB2, `src/mpfb/data` | CC0 1.0 | nur beim Bauen |
| MediaPipe 0.10.21 | PyPI | Apache-2.0 | nur beim Bauen, misst Gesichtspunkte auf dem eigenen Rechner |
| `ktx2-encoder`, `gltfpack`, `meshoptimizer`, `@gltf-transform` | npm | MIT / Apache-2.0 | nur beim Bauen |
| Blender (`bpy`) 5.3.1 | PyPI | GPL (Programm, nicht das Ergebnis) | nur beim Bauen |

Das Gesicht des Spielers im Testlink stammt aus einem Foto der auftraggebenden Person. Foto und fertige Figur liegen in `private/`, das von Git ausgeschlossen ist. Im Repository liegt die allgemeine Figur ohne dieses Gesicht.

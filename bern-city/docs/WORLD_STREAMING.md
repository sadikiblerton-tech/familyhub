# Welt laden und Detailstufen

## Kacheln
`public/models/props/tiles.json` nennt Grösse (256 m), Ursprung und vorhandene Kacheln. `Tiles.step()` läuft alle 0.4 s und lädt die nächste fehlende Kachel im Radius (Mobilgerät 520 m, sonst 1400 m); ab dem 1.35-fachen Radius wird sie samt Collidern entfernt. Beim Start wird auf die Kacheln im Umkreis von 90 m um b485 gewartet.
In jeder Kachel: `ground_*`, `groundlow_*`, `decal_*`, `track_*`, `build_*`, `extra_*`, in Feldern von 128 m. Boden-Collider sind Dreiecksnetze aus `ground_*`, nach Oberfläche getrennt; Löcher im Boden sind darum auch Löcher in der Kollision.

## Detailstufen
| Stufe | Boden | Fassaden, Möbel | Bäume |
|---|---|---|---|
| LOD0 | bis 60–70 m vom Feld | volle Bausteine | bis etwa 30 m |
| LOD1 | `groundlow`: 31 % der Dreiecke, höchstens 5 cm Abweichung | vereinfacht | bis etwa 95 m |
| LOD2 | – | flach, Fenster im Shader | Bildkarte |
| LOD3 | `far.glb`, Alpenpanorama | Fensterraster auf Fernhäusern | im Ferngürtel |

Bausteine und Bäume überblenden mit komplementärem Punktraster (`lod.ts`, `material.ts`): an jedem Bildpunkt ist genau eine Stufe da. Der Boden schaltet hart um, mit 10 m Hysterese. Hügel sind in 8 Sektoren geteilt und werden nach Blickrichtung ausgeblendet.

## Zeichenaufrufe und Schatten
Je Baustein und Stufe ein `InstancedMesh`; `LodInstances.update()` sortiert nur neu, wenn sich die Kamera um rund 0.9 m oder 8 Grad bewegt. Alle Stadtflächen teilen ein Material mit Textur-Array; die Schicht steht im Vertex (`_data`).
Schatten wirft bis 45 m die mittlere, danach die einfachste Stufe; kleine Dinge nur in der Nähe.

## Neu bauen
`tools/city/build.sh` (Reihenfolge prepare, textures, rooms, signs, leaves, buildings, ground, props, trees, far, export, pack). Nur Gebäude geändert: `buildings.py`, `export.py`, `pack.mjs tile`. `ground.py` braucht etwa 2 Minuten.
Messwerte stehen in `docs/handoff/city.md`.

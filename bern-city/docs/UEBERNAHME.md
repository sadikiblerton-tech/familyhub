# Übernahme der Nachbesserung ins Hauptprojekt

Ausgangspunkt ist Stand 76aecf3. `git diff 76aecf3 -- src tools` zeigt genau diese Runde. Was früher dazukam, steht in `NOTIZ_LEISTUNG.md` und `NOTIZ_WELT.md`.

**Reihenfolge:** zuerst `src/`, dann `tools/city/`, dann die Welt **neu erzeugen**. Die Dateien unter `public/` nicht von Hand mischen; sie passen nur zusammen, wenn alle aus demselben Lauf stammen.

## src: Programm
| Datei | Was | Warum |
|---|---|---|
| `vehicle/vehicle.ts` | Jedes Material bekommt seinen Schlüssel als Namen | Scheiben, Linsen und rote Linsen hiessen alle "glass" und wurden zu einem Netz verschmolzen: rotes Rücklicht weg, Heckscheibe falsch |
| | `crease()` beim Laden: Lack der zweiten Stufe (beim Lieferwagen auch der ersten) bekommt Normalen mit harten Kanten | gemittelte Normalen sahen wie Beulen aus |
| | volle Stufe für alle Autos bis 9 m statt 5.5 m | am Start steht ein Lieferwagen 8.7 m vor der Kamera |
| `vehicle/merge.ts` | `simpleWheel()` neu, jede Fläche mit eigenen Ecken | helle Nabe färbte den ganzen Reifen weiss |
| `interior/index.ts` | "Lift rufen" nur auf dem eigenen Stock | alle Stockwerke liegen übereinander, der Knopf rief den falschen Lift |
| | Bettwäsche wirft auf dem Telefon keinen Schatten | 103'000 Dreiecke pro Schattenbild, das Bettgestell wirft den Schatten schon |
| `interior/materials.ts` | `flatMirrors`: matte Metallfläche statt Spiegel in der Telefonstufe | war schwarz. Wird in `interior/index.ts` gesetzt |
| `render/csm.ts` | neue Ebene `LAYER.SUN = 4`; Schattenkarte eilt beim Fahren voraus; `inside` lockert die Sonnenschwelle | weniger Neuzeichnen. **Prüfen, ob Ebene 4 im Hauptprojekt frei ist** |
| `core/zones.ts` | Aussenwelt liegt beim Neuzeichnen nur auf Ebene SUN, Fensterausschnitt bleibt dabei an | sonst wurde drinnen die ganze Siedlung ins Bild gezeichnet. Braucht `csm.ts` |
| `gameplay/index.ts` | Kamera beim Einsteigen hinter den Wagen | sie blieb seitlich stehen |
| `ui/ui.ts`, `ui/style.css` | Knöpfe nur in passender Höhe; lange Listen in zwei Spalten; Tempo unten in der Mitte; Leistungsanzeige in vier Zeilen | Liftliste musste gerollt werden, Tempo lag über dem Auto |
| `world/index.ts` | Fahnenmast zählt als Pfosten für die Kollision | neues Objekt |
| `world/material.ts` | Putz fast ohne Regenstreifen und Wolken, etwas heller und wärmer; Asphalt neutraler; Risse schmaler und seltener | Fassaden waren grau-blau und fleckig |
| `world/vegetation.ts` | Kronenkern mit Löchern, hellere Schattenseite, Blumen etwa halb so gross und nur nah | glatte Flächen in den Kronen, zu grosse Blumen |

## tools/city: Welt
| Datei | Was | Warum |
|---|---|---|
| `buildings.py` | Lifttürme: Flächen zeigen nach aussen; Anthrazit ohne Blaustich | man sah in hohle Türme |
| | Decke und Sturz über dem eigenen Balkon | der Himmel war durch die Decke zu sehen |
| | keine Lichtkuppel auf Garagen; `bike_shelter()` ersetzt b316 als Haus | nach Foto und Luftbild |
| `modules.py` | Bänder heller und wärmer; Sockelgeschoss der Hochhäuser taupe und glatt | Referenzfotos |
| `landmarks.py` | Glockenturm neu (Kragen, drei Sechsecktafeln, 18 Glocken, Kugel, Stern); Marabut neu (dunkel, Ringe, Wasserfäden); Blätter in den Schalen | Referenzfotos |
| `ground.py` | Farbtöne von Strasse, Parkplatz, Hof; Platz mit kleinen Steinen und dunkleren Bändern; bündige Kanten haben eine Oberseite | weisse unterbrochene Linie am Rasenrand |
| `props.py` | Zäune und Mauern öffnen sich, wo ein Fussweg aus `roads.json` quert; Wartehalle ohne schwarze Scheiben; Wartehalle 1.6 m weiter von der Haltetafel weg (sie schnitt die Tafel); Fahnenmasten, Velos; `FENCE` als dünne Wände; zweite Stufe für Schwellen | Schwellen waren in der Ferne 69'000 Dreiecke |
| `playground.py` | Spielplatz nach dem Luftbild, Mauern aus rotem Beton mit runden Löchern nach dem Foto, mit Kollision; von `ground.py` und `props.py` eingebunden | je Objekt nur eine Fassung |
| `roofs.py` | Dacharten nach dem Luftbild; von `buildings.py` eingebunden | |
| `kit.py` | Holz: Maserung längs, schmale Latten ohne Brettfugen | Tische und Bänke sahen gemauert aus |
| `modules.py` | Fernstufe der Loggien mit Seitenwänden und Decke | man sah schräg durch das Haus |
| `trees.py` | Hecken offen und Stämme beiseite, wo ein Fussweg durchgeht; Kronen unregelmässiger, Kern kleiner, Nadelbäume lockerer; Trambett zählt als Rasen; Hecke am Hauptweg, Hecken mit Endflächen | Referenzfotos |

## Welt neu erzeugen
In `tools/city`, mit der Python-Umgebung des Projekts, in dieser Reihenfolge:

```
python buildings.py
python ground.py          # rund 2 Minuten
python props.py
python export.py
node pack.mjs
node clear_lanes.mjs      # immer nach pack.mjs
python trees.py model
python trees.py place     # immer nach ground.py
python ground_detail.py
node pack_veg.mjs glb tex wear
node clear_lanes.mjs      # nochmals: Bäume und Hecken aus den Fahrspuren
```
Danach `npm run build` und `python pack.py`. Ohne Änderung am Boden reichen `buildings.py` bis `clear_lanes.mjs`.

## Erzeugte Dateien
`public/world/buildings_tiles/*`, `public/models/props/{instances,modules,physics,veg}*`, `public/textures/ground.png`, `public/textures/vegetation.ktx2`. Alles selbst erzeugt, keine neuen fremden Dateien. `ASSET_LICENSES.md` ist deshalb unverändert.

## Mögliche Konflikte
- Hat das Hauptprojekt `b316` oder den Spielplatz anders gebaut, nur eine der beiden Fassungen behalten.
- `physics.json` enthält 610 neue Zaunwände. Wer neue Wege anlegt, muss Lücken in `furniture.json` lassen.
- Nach der Übernahme prüfen: Lift rufen auf mehreren Stockwerken, Fahrt aus der Garage, Schlafzimmer unter 1.5 Mio. Dreiecken.

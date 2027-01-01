# Übergabe: traffic (Verkehr, Tram/Bus, Passanten, Lichtsignale)

Stand 1.1.2027. Alles liegt in `src/sim/**`; der Kern `src/sim/core` hat kein three.js und kein DOM und läuft in Node.

## Was da ist

- **Autoverkehr** (`traffic`): spurgebunden auf `world/roads.json`, IDM-Folgemodell, Rechtsvortritt, Kein Vortritt, Fussgängerstreifen, Ampeln, Tramvortritt, Tempolimiten, Kurventempo nach Krümmung, Fahrertypen, Dichte nach Stunde und Wochentag, Ein- und Ausparken in echten Parkfeldern, Entstehen und Verschwinden nur ausser Sicht, Auflösen von Blockaden.
- **Darstellung:** die nächsten Autos sind echte `Vehicle` (kinematisch, mit Fahrer), der Rest ist instanziert (`fleet.ts`, LOD1 unter 55 m, sonst LOD2) mit Licht und Lichtkegel. Nach einem Aufprall wird das Auto dynamisch und verlässt die Simulation.
- **Tram 8** (`transit`): fährt auf den echten Gleisen, hält, Türen, Ansage, sitzende Fahrgäste. Einsteigen, mitfahren und aussteigen per Interaktion. **Bus 27 und 25** fahren im Autoverkehr mit Haltestellen.
- **Passanten** (`people`): Tagesablauf nach Stunde, Wege Haus/Laden/Tram, Bänke, Telefon, Gespräche, Gruppen, Streifen, Ausweichen, Blick zur Spielfigur, Reaktion auf Hupe und Beinahe-Unfall, Regenschirme. Simuliert werden dreimal so viele, wie Figuren sichtbar sind.
- **Lichtsignale** (`signals`): Steuerung. Die Autoampeln kommen vom Paket city (`world.setSignal(index, phase)`); fehlen sie, baut traffic eigene. Die Fussgängerampeln baut immer traffic.

## API

```ts
import { createSystems } from '../sim/index';            // Reihenfolge: traffic, transit, people, signals
const T = ctx.get<TrafficSystem>('traffic');
T.sim; T.world;                                          // Simulation (cars, bays, stats) / SimWorld
T.onCrash = (vehicle, impulseNs) => {};                  // Spielfigur hat ein Verkehrsauto getroffen
T.hub.extra.push(() => [{ x, z, r, vx, vz, id, still, ped }]);  // eigene Hindernisse, Typ Thing
T.hub.claim(vehicle, true);                              // Fahrzeug gehört zum Verkehr, zählt nicht als Hindernis
const B = ctx.get<TransitSystem>('transit');
B.ride;                                                  // Tram mit Spielfigur oder null
B.departures('h00');                                     // [{ line, dest, min }], nur Tram
B.enter(); B.exit();                                     // wie die Interaktionen tram_board / tram_leave
ctx.get<PeopleSystem>('people').sim.noise(x, z, y);      // Leute in 24 m schauen hin
ctx.get<SignalSystem>('signals').state('s00');           // green | amber | red | redamber | dark; auch Gruppe 'g0a'
```

Die Interaktion zum Einsteigen ist nur bei offener Tür und `player.enabled` aktiv. Während der Fahrt ist die Spielfigur abgeschaltet und `rig.object` wird von transit gesetzt: in dieser Zeit nicht teleportieren.

Wer `SimWorld` ohne Browser braucht: `new SimWorld(new Network(data), { seed, cars, people, clock })`, pro Tick (0,05 s) `observe()` und `step()`. `data.exclude` sperrt Flächen; gesetzt sind `terrainHole` und `apron` aus `models/interior/site.json` (Entscheid b485).

**Annahme an city:** der Index in `setSignal` entspricht der Reihenfolge von `signals` in `roads.json`. `props.py` überspringt einen Mast, wenn `off_road` keinen Platz findet; dann wäre alles dahinter verschoben. Heute sind es 9 von 9.

## Getestet

`node tools/sim/test.mjs [--hours 8,23] [--minutes 30] [--seed 7] [--rain 1] [--verbose] [--out x.json]`, je 30 simulierte Minuten, letzter Stand des Kerns:

| Lauf | Autos Ø | Leute Ø | Tempo Ø | Ergebnis |
|---|---|---|---|---|
| 8:00, Seed 7 | 32,7 | 113,6 | 25,9 km/h | alle Prüfungen bestanden |
| 23:00, Seed 7 | 5,0 | 4,2 | 26,2 km/h | alle bestanden |
| 8:00, Seed 5 | 32 | 117 | 26 km/h | alle bestanden |
| 12:00, Seed 99 | 28 | 103 | 26 km/h | alle bestanden |
| 15:00, Seed 3 | 28 | 109 | 26 km/h | alle bestanden, 14-mal Bank benutzt |
| 17:00, Seed 21, Regen | 38 | 83 | 26 km/h | alle bestanden |

Geprüft: keine Überlappung, Spurtreue, niemand steht über 90 s, kein Rotlicht, niemand im Gebäude, kein Auto durch Passanten, kein Tram durch Autos, nichts erscheint in Sicht, Dichte nach Stunde. 8:00 zweimal gerechnet ergibt dieselbe Prüfsumme (`f8e77a127d17`).

**So sind die Zahlen zu lesen:**
- «Niemand steht über 90 s» gilt auch, weil stehende Autos nach 65 s entfernt werden, sobald sie ausser Sicht sind (1 bis 17 pro Lauf). Die längste Standzeit ist darum immer 65 s.
- Spurtreue heisst: Achse höchstens 0,75 m neben der Spurmitte, in der Nähe von Knicken in den Kartendaten 1,7 m. Grösster Wert 1,57 m.
- Die Fehler wurden an genau diesen Seeds behoben. Andere Seeds können noch seltene Kontakte zeigen; 12:00 und 17:00 haben vorher je einen gefunden.

Im Browser (Chromium ohne Grafikkarte, nur Einzelbilder) angeschaut: Autos, Bus 27, Tram aussen und innen, Einsteigen bis Aussteigen, Regenschirm, Bank mit Telefon, Ampeln bei Tag und Nacht. Hupe und Aufprall nur über Werte geprüft.

## Was fehlt oder falsch aussieht

- **Nie in Bewegung gesehen.** Gang, Anfahren, Kurven und Türen sind nur aus Einzelbildern beurteilt. Bildrate auf echtem Gerät und iPhone sind nicht gemessen.
- Es fehlen S-Bahn, Velos, Motorräder, Hunde, Blaulicht, Baustellen, Kinder (keine Modelle).
- Fahrplan: Takte sind eigene Annahmen, kein GTFS. Bus: niemand steigt sichtbar ein, die Spielfigur kann nicht mitfahren.
- Überholt wird nur um stehende Hindernisse. Schlichtung von Engstellen bremst vereinzelt unphysikalisch hart (Auto steht in einem Tick).
- Wer feststeckt, ignoriert nach 5 s für 3 s andere Passanten und kann durch sie hindurchgehen (bis 71-mal in 30 min).
- Acht Modelle für bis zu 70 Figuren: Doppelgänger sind sichtbar, nur die Kleiderfarbe wechselt. Die Kleidung passt nicht zur Jahreszeit (T-Shirt am 18. Dezember).
- Schirm bleibt auch unter dem Dach offen, die Finger umschliessen den Stock nicht ganz. Sitzende Fahrgäste sind starr und wechseln nicht an der Haltestelle. Eine Stimme zur Ansage gibt es nicht, nur Text. Die Tramglocke ist ein tiefer gespielter Liftgong.
- Rot-Gelb wird an den city-Ampeln als Rot gezeigt (kein eigener Zustand in `setSignal`).
- Der Netzaufbau beim Laden dauerte in Node 1,7 bis 3,7 s auf der belasteten Maschine.

## Für andere Pakete

- geo: 66 Spuren werden beim Laden zurechtgerückt (bis 1,40 m), weil sie zu nah an der Gegenspur liegen.
- city: in einem Nachtbild 11,7 Mio. Dreiecke; Figuren, Tram und Signale machten davon rund 50 000 und 17 Draw Calls aus (ohne Autos gemessen).

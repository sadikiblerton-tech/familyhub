# Leistungsanalyse für iPhone und Safari

Stand: Commit `775de55`, Stufe `performance` (die jedes Handy bekommt, `src/core/quality.ts:35`). Nur Analyse, kein Quellcode geändert.

## Was die Zahlen aussagen und was nicht
- **Kein iPhone stand zur Verfügung. Bildrate, GPU-Zeit und Wärme auf dem Gerät sind nicht gemessen.** Spalten mit «Schätzung» sind Schätzungen.
- Gemessen in Chromium ohne GPU (SwiftShader), 852×393 CSS-Pixel, DPR 3, gerendert also 1065×491. Andere Arbeiten liefen auf derselben Maschine; Einzelwerte streuen bis etwa 30 %.
- Verlässlich: Pässe, Draws, Dreiecke, Bytes, Speichergrössen, Anzahl Shader, Fragmentzahl (gezählt, nicht gestoppt).
- Skriptzeiten: mit abgeschalteten Draw-Aufrufen. «×4» ist CPU-Drosselung von Chromium, ein Ersatzwert, kein iPhone-Modell. Zeiten des Software-Renderers taugen nur als Anteil; Bandbreite und Kachelspeicher einer Apple-GPU bildet er nicht ab.

## Kurzfassung
1. **Jeder Physikschritt verschwendet 1,6 ms und 2,5 MB Speicher, ohne etwas zu rechnen.** Bei 30 Bildern/s sind es zwei Schritte pro Bild. Eine Zeile behebt es (Punkt 1). Grösster gemessener CPU-Posten.
2. **Der Bodenshader ist der teuerste Teil des Bildes**, rund die Hälfte des Hauptpasses im Software-Renderer.
3. **Dreiecke über Budget an 4 von 6 Orten**, am schlimmsten in der Wohnung (2,54 M), weil draussen alles weitergezeichnet wird.
4. **Die dynamische Auflösung greift erst über 37 ms** und lässt 30 Bilder/s als gut gelten.
5. **Shader werden beim ersten Umsehen nachgebaut**: bis 307 ms in einem Bild.

Nicht lohnend als erster Schritt, entgegen der Vermutung aus dem Code: Wolken (rund 1 % des Hauptpasses), Nachbearbeitung (rund 2 %), die 5 Spotlichter mit Stärke 0 (kein messbarer Unterschied), Gras.

## Messwerte

### Bild an sechs Orten (Budget: 1,5 M Dreiecke mit Schatten, 400 Draws, Ziel unter 250)
| Ort | Draws | Dreiecke | davon Schatten (Draws / Dreiecke) | Haupt (Draws / Dreiecke) | GL-Aufrufe |
|---|---|---|---|---|---|
| Strasse | **405** | **1,70 M** | 159 / 629k | 233 / 1075k | 2113 |
| Wiese | 254 | **1,81 M** | 90 / 649k | 151 / 1158k | 1379 |
| Tramhalt | 270 | 1,30 M | 67 / 367k | 190 / 931k | 1722 |
| Fahren | 345 | 1,34 M | 166 / 599k | 166 / 742k | 2070 |
| Garage | 272 | **1,81 M** | 84 / 574k | 175 / 1237k | 1691 |
| Schlafzimmer | 350 | **2,54 M** | 112 / 861k | 225 / 1676k | 2124 |

Fett: über Budget (vier Orte bei den Dreiecken, einer bei den Draws).

Grösste Gruppen (Dreiecke / Draws): `city_tiles` 364–454k / 41–63, `city_instances` bis 394k / 74 plus Schatten bis 396k / 57, Wohnung 331k / 35 plus Schatten 172k / 8, `fleet` 66–263k / 8 (263k in der Garage für parkierte Autos), eigenes Auto 116k / 59 plus Schatten 106k / 41, Fernrelief 60–94k / 5.

### Pässe pro Bild (überall gleich)
| Pass | Ziel | Bemerkung |
|---|---|---|
| Wolkenkachel | 512², RGBA16F | 1 von 36 Kacheln |
| Schatten | 2048², **RGBA8 und D24** | jedes Bild neu |
| Haupt | 1065×491, RGBA16F + D24, **2× MSAA** | |
| Auflösen | 1065×491, RGBA16F + D24 | eigener `blitFramebuffer`, **Farbe und Tiefe** (Maske 16640) |
| Belichtung | 32² und 1², R16F | 2 Pässe |
| Bloom | 267×123 bis 17×8, RGBA16F | 5 hinunter, 4 hinauf |
| Ausgabe | Canvas, RGBA8 | Tonwert, Schärfe, Korn |

### Skriptzeit pro Bild (ms, Draws abgeschaltet)
| Ort | simulate Mittel | davon `physics.step` | renderFrame Mittel | simulate ×4 (Median / 95 %) | renderFrame ×4 (Median / 95 %) |
|---|---|---|---|---|---|
| Strasse | 4,9 | 3,0 | 3,9 | 20 / 42 | 20 / 72 |
| Wiese | 2,7 | 1,7 | 2,1 | 16 / 24 | 16 / 21 |
| Tramhalt | 3,2 | 2,2 | 2,6 | 16 / 33 | 12 / 28 |
| Fahren | 3,6 | 2,2 | 4,3 | 26 / 48 | 27 / 81 |
| Garage | 3,6 | 2,3 | 2,7 | 23 / 31 | 24 / 32 |
| Schlafzimmer | 2,7 | 1,8 | 2,5 | 16 / 24 | 18 / 28 |

Alle anderen Systeme zusammen liegen unter etwa 1,6 ms (Spieler 0,3–0,6, Welt 0,1–0,3, Verkehr 0,1–0,3, UI 0,04). In `renderFrame` verteilt sich die Zeit auf three.js (`updateMatrixWorld` 0,3–1,1, `setProgram`, `renderBufferDirect`, `multiplyMatrices`); reine GL-Aufrufe ohne Draws 0,4–3,3 ms.
Lücke: Während der Messung war keiner der 8 Passanten-Plätze belegt (4 Personen in der Simulation). Kosten sichtbarer Passanten sind nicht gemessen.

### Übermalung (ausgeführte Fragmente je Bildpunkt, gezählt)
| Ort | Boden | Bauten | Pflanzen | Rest | Summe | Höchstwert | ohne Tiefentest |
|---|---|---|---|---|---|---|---|
| Strasse | 0,55 | 0,49 | **1,60** | 0,26 | 2,9 | 75 | 7,1 |
| Wiese | 0,54 | 1,10 | 0,87 | 0,16 | 2,7 | 41 | 8,3 |
| Tramhalt | 0,61 | 0,83 | **2,68** | 0,15 | 4,3 | 47 | 9,1 |
| Fahren | 0,70 | 0,33 | **2,10** | 0,23 | 3,4 | 88 | 7,8 |
| Garage | 0,08 | 0,72 | 0,91 | 1,25 | 3,0 | 40 | 8,3 |
| Schlafzimmer | 0,21 | 1,86 | 1,46 | 2,85 | **6,4** | 43 | 14,4 |

### Anteile am Hauptpass (Software-Renderer, Strasse, halbe Auflösung, kleinster / mittlerer Wert von 7 Läufen, ms)
Alles 582 / 707. Ohne Boden und Markierung **305 / 368**. Ohne alle Kacheln 286 / 314. **Anisotropie 1 statt 4: 466 / 511**. Ohne Vegetation 534 / 601. Ohne Gras 586 / 768. Ohne Himmel 621 / 697. Ohne Schattenabfrage 598 / 653. Ohne Spotlichter 606 / 807. Die letzten vier sind vom Rauschen nicht zu unterscheiden.
Volle Auflösung: Hauptpass 2116 / 2489, mit Schattenpass 2684 / 2903 (der Schattenpass kostet etwa ein Fünftel), Nachbearbeitung allein 40 / 54, Wolkenkachel 18.

### Uploads
Ruhiges Bild 0,11 MB (bis 0,21), vor allem Flotte und Knochentexturen. Spitzen: beim Umsehen 33 von 240 Bildern über 0,5 MB, höchstens 1,66 MB in 446 `bufferSubData`-Aufrufen; beim Gehen 28 von 960 Bildern, höchstens 1,47 MB. In diesen Bildern kosten beide Skriptteile zusammen etwa 2–9 ms mehr (ungedrosselt).

### Shader
34 Programme beim Titelbild, 66 nach allen Orten. Nach dem Tippen auf Start: 13 Programme in den ersten zwei Bildern (93 und **307 ms**). Beim ersten Umsehen 9 Programme in 7 Bildern (je 32–**131 ms**). Beim Weitergehen nochmals 3 (57 ms). Die Zeiten stammen vom Software-Treiber; auf iOS fallen andere an, die Stellen sind dieselben.

### Aussetzer durch Himmel und Licht
In 2 Minuten Spiel (Zeitraffer 12, ab 09:30) lief `atmo.update` 10-mal zu 13,3 ms reinem Skript, also **alle rund 12 s**; die Umgebungsbeleuchtung (`updateIbl`) 2-mal. Deren Skript kostet 2,9 ms, das Zeichnen im Software-Renderer 906 ms (rund 40 % eines Hauptpasses in voller Auflösung).

### Speicher
| Posten | MB |
|---|---|
| Texturen gesamt (nach Besuch aller Orte) | **322** (Budget 350) |
| – Farbatlas-Texturen 2048² sRGB unkomprimiert, 3 Stück (Blätter, Bäume, Schilder) | 64 |
| – Materialarrays 512²×21, Farbe und Normale, unkomprimiert | 56 |
| – Schmutz- und Fernkarte 2200×2000, unkomprimiert | 45 |
| – Schattenkarte: RGBA8 16 und D24 16 | 32 |
| – 2048²-Texturen, schon blockkomprimiert, 11 Stück (Lightmaps, Innenraum, Figur) | 51 |
| – Raumatlas 2048×752, Alpenpanorama 2× 4096×192 | 14 |
| Renderbuffer (MSAA 12, Würfelkanten 2) | 14 |
| Geometrie (Welt 74, Innenraum 26, Fahrzeuge um 15) | 122 auf der GPU, dazu die Kopie in JavaScript |
| JS-Heap nach GC | 410–427, Spitze beim Laden 482 |
| Download-Pakete als Blob | 129 |

Die Blöcke sind hier BC7, auf dem iPhone voraussichtlich ASTC 4×4 mit gleicher Grösse. Die Einträge beim JS-Heap können Geometrie-Kopien mitzählen; die Zeilen darum nicht addieren.

### Laden (lokaler Server, also ohne Netzzeit)
132 MB in 10 Paketen, bereit nach 15,2 s (mit Profiler), unverpackt 11,4 s. Längste Blockade des Hauptfadens: **6,1 s** (unverpackt 3,0 s) beim ersten Bild, davon 4,5 s Warten auf Shader. Texturen hochladen 0,9 s, JPG zu Pixeln 0,36 s, drei Blockaden von 0,2–0,9 s. Grösste Dateien: `interior.glb` 9,9, `player.glb` 7,4, `terrain.bin` 4,4, Rapier 4,4 (gzip 1,6), 8 Passanten je 2,0–2,4.

## Ursachen, nach erwarteter Wirkung geordnet

### 1. Rapier gleicht nach jedem Schritt 16 082 Kollisionskörper mit JavaScript ab
- **Ort:** `src/physics/physics.ts:33` ruft `world.step()`; in `@dimforge/rapier3d-compat` ruft `step()` danach `mapNewSoftBodies()`. Das läuft über alle Körper hin und zurück durch WASM. Die 16 082 stammen vor allem aus `src/world/index.ts:68` und `:78` (11 487 Quader, 4472 Zylinder).
- **Gemessen:** `world.step()` 1,6 ms, ohne Abgleich 0,0 ms (alles schläft). Simulation beim Fahren mit ×4:

| Schrittweite | vorher, zwei Läufe (Median) | ohne Abgleich |
|---|---|---|
| 60 Bilder/s | 10,7 / 12,5 ms | **4,4 ms** |
| 30 Bilder/s | 17,6 / 23,5 ms | **3,9 ms** |
| 15 Bilder/s | 37,5 / 39,6 ms | **7,0 ms** |

  Müll pro Bild: 3,0 MB, danach 0,45 MB (bei 60 Bildern/s 180 statt 27 MB/s). Dazu schaukelt es sich auf: langsames Bild, mehr Schritte, noch langsameres Bild (`src/core/game.ts:96` erlaubt 7 Schritte).
- **Änderung:** in `Physics.init()` nach Zeile 25: `(this.world as unknown as { mapNewSoftBodies(): void }).mapNewSoftBodies = () => {};`. Der Abgleich dient Körpern, die WASM selbst anlegt (weiche Körper); das Spiel hat keine. `removeCollider` und `removeRigidBody` pflegen die Listen selbst. Zusätzlich in `game.ts:96` höchstens 3 Schritte.
- **Geprüft:** 7 s Fahrt mit gleichem Zufall ergab mit und ohne Abgleich dieselben Positionen der wachen Körper auf 1 cm an drei Zeitpunkten, keine Fehler. Nicht geprüft: Kachel mit Kollisionskörpern entladen, Türen, Lift, Strahltests nach Entfernen.
- **Ersparnis:** gemessen wie oben. Danach ist das Zusammenfassen der 16 000 Körper nicht mehr dringend.

### 2. Bodenshader: 4 Array-Abfragen mit Gradienten, Anisotropie 4, mehrere Rauschabfragen
- **Ort:** `src/world/material.ts:108-113` (`sampleFree`), Aufruf `:163`; 9-fach-Schatten `src/render/shading.ts:83-92`; Raumschleife `shading.ts:41-54`; Anisotropie `src/core/quality.ts:11`.
- **Gemessen:** Boden und Markierungen machen im Software-Renderer 48 % des Hauptpasses aus. Anisotropie 1 spart dort 20–28 %.
- **Änderung:** (a) für `performance` ab etwa 12 m nur eine statt zwei Mischproben, ganz fern nur `uLow`; (b) Anisotropie 2 für die Arrays; (c) Schatten mit 4 statt 9 Proben; (d) `bernIndoor` für Boden im Freien per `#define` weglassen; (e) Nässe-Teil nur als eigene Variante bei Regen, vorab gebaut.
- **Ersparnis (Schätzung):** 20–35 % der Fragmentzeit draussen.

### 3. `discard` im gemeinsamen Stadtmaterial hebelt die Verdeckungsprüfung der Apple-GPU aus
- **Ort:** `src/world/material.ts:71-72`, eingesetzt in `:155`, weitere `discard` in `:184`, `:208`, `:212`. Auch Boden und feste Bauten tragen den Code, obwohl `vFade` dort immer 0 ist. Pflanzen: `src/world/vegetation.ts:44` und `:49`, beidseitig. Instanzen sind unsortiert (Kugelradius 1e6, `src/world/lod.ts:33`).
- **Quelle:** Apple: erst Undurchsichtiges, dann Material mit `discard`, dann Durchsichtiges [1][2]. Nur ohne `discard` schattiert die GPU allein das sichtbare Fragment.
- **Gemessen:** 2,7–6,4 ausgeführte Fragmente je Bildpunkt, Spitzen 40–88 in Baumkronen. Für undurchsichtige Teile wäre knapp 1 möglich.
- **Änderung:** (a) Überblendung nur unter `#ifdef CITY_INST` und dort nur für Stufen im Übergang; (b) Markierung, Schilder und Netz (`:184`, `:208`, `:212`) als eigenes Material; (c) Reihenfolge über `renderOrder`: Innenraum/Figur, Bauten, Boden, Instanzen, zuletzt Pflanzen und Himmel; (d) Kronen: ab der mittleren Stufe weniger, dafür dichter gefüllte Karten, Karten eng um die Blätter schneiden.
- **Ersparnis (Schätzung):** 15–30 % der Fragmentzeit, in der Wohnung mehr. Auf dem Gerät prüfen, neuere Chips gehen mit `discard` besser um [1].

### 4. Dynamische Auflösung zielt auf 30 Bilder/s und reagiert spät
- **Ort:** `src/core/game.ts:111-113`, Untergrenze und Neuanlage `src/render/pipeline.ts:235`.
- **Befund (aus dem Code):** Sie senkt erst über 37,3 ms, sammelt dafür 1,2 s und geht höchstens auf 80 %. Zwischen 17 und 37 ms geschieht nichts: das Bild springt zwischen 16,7 und 33,3 ms. Genau das liest sich als «nicht flüssig». Jede Stufe legt alle Ziele neu an.
- **Änderung:** zwei feste Betriebsarten. Wird 16,7 ms gehalten: 60. Sonst nach etwa 2 s **gleichmässig 30** (jedes zweite `requestAnimationFrame` zeichnen) statt Wechsel. Auflösung bis 65 % erlauben, Ziele einmal in Höchstgrösse anlegen und per `setViewport` und UV-Massstab nur teilweise nutzen. Erst nach Punkt 1, sonst sinkt die Auflösung wegen der CPU.
- **Grenze von Safari:** WebKit gibt höchstens rund 60 Bilder/s, im **Stromsparmodus, bei starker Erwärmung und in fremden iframes ohne Berührung 30** [3][4]. Nicht umgehbar. Das Spiel muss bei 30 sauber laufen und sollte die Rate an den rAF-Abständen erkennen.
- **Ersparnis (Schätzung):** keine Rechenzeit, aber grösster Gewinn an Gleichmass. 65 % Kantenlänge sind 42 % der Bildpunkte.

### 5. Draussen wird auch drinnen voll gezeichnet
- **Ort:** keine Zonenabfrage in `src/world/index.ts`, `src/world/lod.ts:45` ff. und `src/sim/fleet.ts:42`; die Zone ist bekannt (`src/interior/index.ts:163-169`).
- **Gemessen:** Garage zeichnet 453k Kacheln, 276k Instanzen, 263k Flotte, 92k Fernrelief und dazu 69k, 352k und 70k im Schattenpass. (Die Aussenschale war dabei sichtbar, das Tor vermutlich offen; eine Ausnahme für das geschlossene Tor gibt es für Welt und Flotte im Code nicht.) Schlafzimmer 2,54 M.
- **Änderung:** je Zone eine Sichtliste. Garage bei geschlossenem Tor: Welt, Flotte (ausser Garage), Pflanzen, Fernrelief und Sonnenschatten aus. Wohnung: nur der Kegel durch das Fenster, `LodInstances` auf grobe Stufe, Schatten nur aus Wohnung und Fassade.
- **Ersparnis (aus den Gruppen gerechnet):** Garage bei geschlossenem Tor von 1,81 auf etwa 0,2–0,3 M. Schlafzimmer auf etwa 1,2–1,4 M (Schätzung).

### 6. Schatten: 2048² jedes Bild, mit unnötigem Farbziel
- **Ort:** `src/render/csm.ts:39` (`every = i < 2 ? 1`), `quality.ts:11`; Farbziel von three.js (`WebGLShadowMap.js:253`).
- **Gemessen:** 367–861k Dreiecke und 67–166 Draws, ein Drittel der gesamten Geometrie. 32 MB Ziel je Bild, das sind gerechnet bis 1,9 GB/s Schreibbandbreite bei 60 Bildern/s, falls nichts verworfen wird.
- **Änderung:** 1024² mit 30 m Reichweite; feste Welt nur neu, wenn die Mitte sich um 5 % verschiebt oder die Sonne springt, bewegte Dinge (Spieler, nahe Autos) jedes 2. Bild in eine kleine zweite Karte oder als weicher Fleck; Werfer stets Stufe 2; Innenraumteile des Autos (41 Draws) nicht werfen lassen; Farbziel noch vor dem Wechsel des Framebuffers mit `gl.invalidateFramebuffer` verwerfen.
- **Ersparnis (Schätzung):** 60–80 % des Passes, rund 0,3–0,5 M Dreiecke und 50–120 Draws je Bild im Mittel.

### 7. MSAA wird gespeichert und getrennt aufgelöst, samt Tiefe
- **Ort:** `src/render/pipeline.ts:226-227`; three.js verwirft nur im Oculus-Browser (`WebGLTextures.js:10`, `:2433`, `:2475`).
- **Quellen:** Laden und Speichern der Ziele ist auf Kachel-GPUs der Grossteil der Bandbreite [2]; MDN empfiehlt `invalidateFramebuffer` [5]; ANGLE setzt ohne Verwerfen `Store` [6].
- **Gerechnet:** 12 MB MSAA schreiben, wieder lesen, 6 MB Ergebnis schreiben: etwa 30 MB je Bild, 1,8 GB/s bei 60.
- **Änderung:** auf `performance` ohne AO, SSR und Tiefenschärfe `resolveDepthBuffer: false` und keine `DepthTexture`, `tDepth` im Ausgabepass weglassen. Die MSAA-Tiefe mit `gl.invalidateFramebuffer` verwerfen, und zwar nach dem letzten Draw und **vor** dem Auflösen (danach ist sie schon gespeichert; `scene.onAfterRender` kommt zu spät, also im `onAfterRender` des zuletzt gezeichneten Objekts). Die MSAA-Farbe nach dem Auflösen verwerfen. Zum Vergleich am Gerät: `RGB10_A2` oder `R11F_G11F_B10F` statt `RGBA16F`.
- **Ersparnis (Schätzung):** etwa 10 MB Verkehr je Bild (Tiefe schreiben, lesen, auflösen). Auf SwiftShader nicht messbar, am Gerät prüfen.

### 8. Shader entstehen im Spiel
- **Ort:** kein `compileAsync` in `src/`; Start in `src/main.ts` (`begin`).
- **Gemessen:** siehe oben, 25 Programme nach dem Start, bis 307 ms. Betroffen sind vor allem Lack, Glas, Reifen, Schild, Innenraumstoff, Haut, Haar, Kleidung und drei Schattenmaterialien.
- **Änderung:** unter dem Ladebalken alle Objekte kurz sichtbar schalten, `await renderer.compileAsync(scene, camera)`, danach ein Bild in ein kleines Ziel mit Schatten. **Achtung: Anzahl sichtbarer Lichter gehört zum Programmschlüssel.** Als ich die Spotlichter aus- und einschaltete und der Ort wechselte, entstanden 44 Programme, darunter viele Materialien, die es schon gab. Lichter daher nie zur Laufzeit über `visible` schalten, ausser beide Varianten sind vorab gebaut.
- **Ersparnis:** die Aussetzer nach dem Start entfallen; die Ladezeit wächst etwas.

### 9. Draw-Aufrufe und Materialwechsel
- **Ort:** eigenes Auto 59 Haupt- und 41 Schatten-Draws (`src/vehicle/vehicle.ts`), `city_instances` 54–74 und 47–57, `city_tiles` 41–63.
- **Änderung:** Auto für die Aussenansicht auf 6–8 Meshes zusammenfassen, Schatten als ein Mesh; Kacheln je Material zu einem Mesh; Instanzsätze unter einer Mindestgrösse nicht zeichnen; `matrixAutoUpdate = false` für alles Unbewegte (`updateMatrixWorld` bis 1,1 ms).
- **Ersparnis:** rechnerisch rund 90 Draws beim Fahren (345 auf etwa 255) und rund 50 an der Strasse (405 auf etwa 355); mit Punkt 6 und zusammengefassten Kacheln wird das Ziel von 250 erreichbar (Schätzung).

### 10. Instanzen werden als Ganzes neu sortiert und hochgeladen
- **Ort:** `src/world/lod.ts:47` (Schwelle 0,9 m oder 8 Grad), Upload `:67`; Gras `src/world/vegetation.ts:136` und `:144`; Flotte lädt jedes Bild die volle Kapazität, `src/sim/fleet.ts:47`, und liest Farben aus Text, `:44`.
- **Quelle:** ANGLE kopiert bei einem noch benutzten Puffer den ganzen Puffer um, ein Teilbereich spart dort nichts [7].
- **Änderung:** Sätze über mehrere Bilder verteilen (je Bild ein Viertel); Auswahl nach 32-m-Zellen, damit Drehen nichts hochlädt; die vier Attribute zu einem verschränkten Puffer; Flotte nur `s.n` Einträge und Farbe nur bei Wechsel; feste Kapazität klein halten.
- **Ersparnis:** Spitzen 1–1,7 MB auf geschätzt unter 0,3 MB, 2–9 ms weniger in rund jedem siebten Bild beim Umsehen.

### 11. Regelmässiger Ruck durch Himmel und Licht
- **Ort:** `src/render/environment.ts:97-98` und `:155-157`, `:195`.
- **Änderung:** Tabelle in `atmo.update` auf 8–10 Bilder verteilen oder im Worker rechnen; PMREM eine Würfelseite je Bild, dasselbe Ziel wiederverwenden statt neu anlegen.
- **Ersparnis:** alle rund 12 s ein Aussetzer von 13 ms (×4: rund 50 ms, gerechnet).

### 12. Speicher
- Apple nennt keine feste Grenze für einen Safari-Tab; sie hängt von Gerät und Last ab. Berichte nennen Abstürze durch viele grosse Texturen (nur aus Suchtreffern, Quelle selbst nicht erreichbar).
- **Ort:** `src/world/textures.ts:7-14` (JPG zu 512² RGBA8), `src/world/index.ts:22-24`, `src/interior/`.
- **Änderung:** Arrays, Blätter, Bäume, Schilder, Schmutz- und Fernkarte offline zu KTX2 (UASTC für Normalen, ETC1S für Farbe), `KTX2Loader` ist vorhanden (`src/core/assets.ts`). Damit entfällt auch `getImageData`. Attributkopien nach dem Hochladen freigeben (`BufferAttribute.onUpload`), ausser für Kollision. Pakete nach dem Entpacken loslassen.
- **Ersparnis (gerechnet, 1 Byte je Punkt):** 165 MB unkomprimierte Karten auf rund 41 MB, Texturen gesamt damit etwa 200 MB. Schatten 1024² spart weitere 24 MB.

### 13. Download 132 MB, Ziel 60 MB
- **Nirgends in `src/` genannt, aber ausgeliefert, rund 13 MB:** `world/building_shells.glb` 4,3, `world/far.bin` 3,8, `world/ortho/core_*.jpg` und `context.jpg` zusammen rund 4,6, `world/groundmask.png` 0,4, `world/trees.json` 0,3, `world/terrain_lo.bin` 0,2.
- `landcover.json` 3,5 MB dient nur der Karte (`src/ui/map.ts`): vorgezeichnetes Bild von rund 0,2 MB genügt.
- Texturen liegen als 1024er JPG (20 MB) vor, das Handy nutzt 512: eigene Handy-Fassung.
- Passanten 17 MB: gemeinsames Skelett, Animationen und Texturen; Innenraum und entfernte Kacheln erst nach dem Start laden.

## Schwächere Verdachtsfälle
- **5 Spotlichter mit Stärke 0** (`src/world/index.ts:46`, `src/vehicle/index.ts:24`): three.js rechnet sie in jedem Material mit. Im Software-Renderer kein Unterschied messbar. Erst am Gerät prüfen, wegen Punkt 8 mit Vorsicht.
- **Wolken** (`src/render/clouds.ts:81`): eine Kachel je Bild rund 1 % des Hauptpasses. Zusätzlicher Pass, sonst unauffällig. Höchstens nur jedes 2. Bild.
- **Raumspiegelungen** (`src/interior/index.ts:183`, alle 45 s, eine Würfelseite je Bild): in den Messungen keine eigene Spitze aufgefallen, nicht gesondert gestoppt.
- **Kacheln nachladen beim Fahren** (`src/world/tiles.ts:42-47`, baut Dreiecksnetze für die Physik): nicht gemessen.

## Empfohlene Reihenfolge
1. Punkt 1 (eine Zeile), Punkt 8 (Vorbauen), Punkt 7 (Schalter).
2. Punkt 5 und 6, danach Budget neu zählen.
3. Punkt 2 und 3 zusammen, da beides im selben Shader liegt. Bilder vorher/nachher vergleichen.
4. Punkt 4, wenn die CPU frei ist. Punkt 10 und 11.
5. Punkt 12 und 13 mit der Asset-Erzeugung.

Dazu eine Anzeige im Spiel (`game.stats()` besteht schon): Bildzeit Median, 95 %, schlechteste, Skriptzeit, Auflösungsstufe. Nur so kommen echte Werte vom iPhone zurück.

## Quellen
Gelesen: [1] Apple, «Tailor your apps for Apple GPUs and tile-based deferred rendering» (developer.apple.com). [2] WWDC20, Sitzungen 10632 und 10631. [3] WebKit, `AnimationFrameRate.cpp`, `halfSpeedThrottlingReasons` (github.com/WebKit/WebKit, main). [4] WebKit, `Document.cpp`, `Page.cpp` (Drosselung fremder iframes, Wärme). [5] MDN, «WebGL best practices». [6] ANGLE, `FrameBufferMtl.mm`. [7] ANGLE, `BufferMtl.mm`. Dazu three.js 0.188 und Rapier, gelesen in `node_modules` und im gebauten Paket.
Nicht erreichbar: bugs.webkit.org (Netzwerkregel). Aussagen aus dortigen Meldungen stammen nur aus Suchtreffern und sind oben so bezeichnet.

Messskripte lagen in `test-out/perf/` (nicht im Repo): `a.mjs` Pässe, `b.mjs` Profil und Müll, `d.mjs` Übermalung, `f.mjs` Anteile, `g.mjs` Uploads, Shader, Speicher, `h.mjs` Laden, `i.mjs` Physikvergleich.

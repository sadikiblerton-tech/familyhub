# Notiz Leistung: was die Welt-Seite beachten muss

Gilt für src/world, public/textures, public/models/props, public/world. Messwerte stehen in `docs/PERFORMANCE_REPORT.md`.

## Grenzen auf dem Telefon
- Bild samt Schattenkarten höchstens 1.5 Mio Dreiecke und 400 Zeichenaufrufe, angestrebt sind unter 250.
- Zum Losspielen auf der Strasse höchstens 60 MB Download (Gruppe `start` plus Programm), Texturen im Grafikspeicher zusammen höchstens 350 MB.
- `pack.py` gibt am Ende die Grösse jeder Gruppe aus. Bitte nach jedem grossen Bau anschauen.

## Schatten: Ebenen (THREE.Layers)
Auf dem Telefon gibt es zwei Schattenkarten: eine stehende, die nur ab und zu neu gezeichnet wird, und eine kleine für alles Bewegte.
- Ebene 0: unbewegt. Alles, was die Welt baut, bleibt auf 0 und landet in der stehenden Karte.
- Ebene 2 (`LAYER.MOVING` in `src/render/csm.ts`): sichtbar und bewegt (Autos, Leute, Tram). Mit `markMoving(objekt)` setzen.
- Ebene 3 (`LAYER.CASTER`): unsichtbar, wirft nur Schatten (einfache Stellvertreter).
- Die stehende Karte wird neu gezeichnet, wenn die Kamera 7 m weiter ist, die Sonne um 0.2 Grad gewandert ist, ein Kachelteil fertig geladen ist oder eine Türe sich ändert. Wer sonst unbewegte Schattenwerfer ändert, ruft `ctx.env.csm.invalidate()` auf.
- Dieses Neuzeichnen kostet so viel wie ein halbes Bild. Kleinteile unter etwa 0.3 m, Gras, Blumen, Schilder, Gitterstäbe und alles am Horizont: `castShadow = false`. Bäume sollen den Schatten aus der einfachen Stufe werfen.
- Wind in Baumkronen bewegt den Schatten auf dem Telefon nicht mit. Das ist so gewollt.

## Was `src/core/zones.ts` an der Welt verändert
- `instances.group`, `tiles.group`, `vegetation.group`, `far.group`: `visible` wird jedes Bild gesetzt (in der Wohnung ohne Fensterblick alles aus). Diese Felder und Namen bitte behalten und `visible` dieser vier Gruppen nicht selbst setzen. Die Gruppe `world` selbst bleibt immer an.
- `tiles.tiles[].meshes[].layers.mask`: 0 heisst "nicht durchs Fenster sichtbar", sonst 1.
- `vegetation.grass.mesh.layers.mask`: Rasenhalme aus oder an (Stufe der Leistungsleiter).
- `instances.drawDistance` wird mit `PERF.view` malgenommen. `vegetation` setzt `trees.drawDistance` jedes Bild selbst; dort bitte ebenfalls mit `PERF.view` (aus `src/core/perf.ts`) malnehmen.

## Bitte vermeiden
- Lichter ein- und ausschalten (`visible` bei PointLight oder SpotLight) oder ihre Zahl ändern: jedes Mal werden alle Shader neu übersetzt. Stattdessen `intensity = 0`.
- Neue Materialien oder `needsUpdate` während des Spielens. Alles, was beim Laden in der Szene steht, wird hinter dem Ladebalken vorübersetzt (`Game.warm`), auch Unsichtbares.
- `discard` und `alphaTest` auf grossen Flächen; auf Telefonen bremst das den Tiefentest. Nur für Blätter und Zäune, und ab mittlerer Distanz mit geschlossener Form.
- Puffer jedes Bild hochladen und im Bildtakt neue Objekte, Arrays oder Vektoren anlegen. `LodInstances` nur neu sortieren, wenn sich die Kamera bewegt hat, und nur den benutzten Teil hochladen (`addUpdateRange`).

## Bitte ändern: Kollisionsflächen der Kacheln (src/world/tiles.ts)
`groundColliders` baut beim Nachladen pro Kachel grosse Dreiecksnetze in einem Zug; im Profil ist das der grösste Halt nach dem Start. `ctx.physics.meshLater(...)` baut dasselbe in kleinen Stücken zwischen den Bildern:
- Aufruf: `await this.groundColliders(n, t);` (das `setTimeout` danach entfällt), Methode `private async groundColliders(...)`.
- Statt `createCollider` und `setSurface`: `t.colliders.push(...await physics.meshLater(new Float32Array(vs), ix, GROUP.STATIC | GROUP.CAMERA_BLOCK, 0.95, s));`

## Dateien und Pakete
- `pack.py` teilt ein: `start` (vor dem ersten Bild), `people`, `flat`, `later` (Kacheln weiter als 190 m vom Startpunkt, Kartenflächen). Neue Dateien landen in `start`. Was erst später nötig ist, bitte in `group()` eintragen; es wird beim ersten Zugriff von selbst geholt.
- Nicht ausgeliefert werden: `world/building_shells.glb`, `world/far.bin`, `world/groundmask.png`, `world/trees.json`, `world/terrain_lo.bin`, `world/manifest.json`, `world/ortho/core_*`, `world/ortho/context.jpg`, und sobald `layers_albedo.ktx2` da ist auch `textures/*_albedo.jpg`, `*_normal.jpg`, `*_orm.jpg`. Wer eine davon neu braucht, nimmt sie aus `SKIP` heraus.
- Bilder als KTX2 (spart Grafikspeicher), Modelle mit meshopt. JSON und Binärdaten werden im Paket von selbst verdichtet.
- Kein Zugriff auf Dateien an `fetch` vorbei (kein XMLHttpRequest, keine CSS-Bilder); für `<img>` gibt es `imageUrl()` aus `src/packs.ts`.

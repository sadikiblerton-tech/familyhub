# BERN CITY – Architektur und verbindliche Schnittstellen

Stand: Phase 1/2, Qualitätsabschnitt **Tscharnergut, Bethlehem (3027)**. Der Originalauftrag steht in `docs/BRIEF.md`.

## Ziel und Technik
- Browser (iPhone Safari, Desktop): Three.js 0.188, WebGL 2 (`WebGLRenderer`), TypeScript strict, Vite, Physik: Rapier (`@dimforge/rapier3d-compat`).
- Assets entstehen offline: Python-venv `/home/user/venv-bern` (bpy 5.3.1, rasterio, shapely, pyproj, laspy, trimesh). Ergebnis sind GLB-Dateien mit Meshopt/KTX2 (`npx gltfpack`), die auch UE5 importieren kann.
- Skelett mit Unreal-Knochennamen, metrische Einheiten, LV95-Ursprung dokumentiert: spätere native Portierung bleibt möglich.

## Koordinaten
- LV95 (EPSG:2056) + LN02-Höhe. Ursprung `E0=2596040, N0=1199630, H0=550`.
- Spiel: `x = E−E0` (Ost), `y = H−H0` (oben), `z = N0−N` (Süd positiv). 1 Einheit = 1 m.
- Blickrichtung `heading h`: vorwärts = (sin h, 0, cos h). Modelle blicken nach **+Z**, oben +Y, **links = +X** (Fahrerseite links, +X).
- Kernbereich (volle Qualität): x −250…250, z −200…200. Kontext (echte, einfachere Gebäude): x −540…560, z −520…480. Dahinter Fernrelief.

## Dateien und Zuständigkeiten (niemand ändert fremde Dateien; Wünsche über `docs/handoff/<paket>.md`)
| Paket | Besitzt |
|---|---|
| geo | `tools/geo/**`, `public/world/**` ausser `buildings*.glb`, `docs/GEODATA_SOURCES.md` |
| engine | `index.html`, `vite.config.ts`, `tsconfig.json`, `src/core/**` (ohne `types.ts`), `src/render/**`, `src/physics/**`, `src/input/**`, `src/ui/**`, `src/audio/**`, `src/main.ts`, `tools/shot.mjs` |
| character | `tools/character/**`, `public/models/character/**`, `src/character/**`, `docs/ANIMATION_SYSTEM.md` |
| vehicle | `tools/vehicle/**`, `public/models/vehicles/**`, `src/vehicle/**`, `docs/VEHICLE_SYSTEM.md` |
| city | `tools/city/**`, `public/world/buildings*.glb`, `public/models/props/**`, `public/textures/**`, `src/world/**`, `docs/WORLD_STREAMING.md` |
| interior | `tools/interior/**`, `public/models/interior/**`, `src/interior/**` |
| traffic | `src/sim/**` (Verkehr, Ampeln, Passanten, Tram) |

Gemeinsamer Vertrag: `src/core/types.ts`. Änderungen daran nur additiv und mit Notiz in `docs/handoff/`.

## Weltdaten (von geo, `public/world/`)
- `manifest.json`: `{origin:{E,N,H}, core:{x0,z0,x1,z1}, context:{…}, terrain:{file,x0,z0,step,nx,nz}, far:{file,…}, ortho:[{file,x0,z0,x1,z1,mpp}], sources:[{name,version,date,licence,url}]}`
- `terrain.bin`: Float32 LE, Zeilen von Nord (z0) nach Süd, Spalten West→Ost, y in Spielkoordinaten.
- `buildings.json`: `[{id, egid?, addr?, use, levels?, core:bool, y0 (Terrain min), eave, top, ring:[[x,z],…] (Uhrzeigersinn von oben), holes:[…], kind:'tower'|'slab'|'row'|'house'|'school'|'church'|'commercial'|'garage'|'other', roof:'flat'|'pitched'|'other'}]`
- `building_shells.glb`: echte swissBUILDINGS3D-Hüllen je Gebäude (`node.name = id`, Kind-Meshes `wall`/`roof`).
- `roads.json`: `{roads:[{id,name,class,width,oneway,maxspeed,surface,bridge,tunnel,pts:[[x,y,z],…]}], lanes:[{id,road,pts,width,speed,next:[id],left?,right?,signal?}], tram:[{id,dir,pts}], stops:[…], crossings:[{id,pts,road,signal?}], signals:[{id,x,y,z,heading,group,lanes:[…]}], foot:{nodes:[[x,y,z]],edges:[[a,b,kind]]}, parking:[{x,y,z,heading,len,wid}]}`
- `landcover.json`: Polygone `[{kind:'asphalt'|'sidewalk'|'cobble'|'grass'|'gravel'|'concrete'|'water'|'bed'|'playground'|'sport'|'rail', ring, holes}]` (disjunkt, in Zeichenreihenfolge aufgelöst).
- `trees.json`: `[{x,y,z,h,crownR,kind:'broad'|'conifer'|'columnar'}]` aus LiDAR.

## Figuren (character)
- `public/models/character/player.glb` (175 cm, männlich, erwachsen, bekleidet) und `npc_*.glb`; gleiches Skelett mit UE-Namen: `root, pelvis, spine_01..03, neck_01, head, clavicle_l, upperarm_l, lowerarm_l, hand_l, thumb_01_l…, index_01_l…, middle_…, ring_…, pinky_…, thigh_l, calf_l, foot_l, ball_l` (`_r` ebenso). Ruhepose blickt +Z.
- Steuerklasse implementiert `ICharacterRig` (siehe types.ts).

## Fahrzeuge (vehicle)
- `public/models/vehicles/<id>.glb`, Ursprung: Mitte zwischen den Achsen auf Bodenhöhe, Front +Z. Benannte Knoten (Drehpunkt = Scharnier/Achse): `BODY, DOOR_FL, DOOR_FR, DOOR_RL, DOOR_RR, TRUNK, HOOD, WHEEL_FL/FR/RL/RR, STEER, PEDAL_GAS, PEDAL_BRAKE, MIRROR_L/R, WIPER_L/R`, Anker als leere Knoten: `A_HANDLE_OUT` (Kind von DOOR_FL), `A_HANDLE_IN` (Kind von DOOR_FL), `A_SEAT` (Hüftpunkt), `A_ENTRY` (Standpunkt am Boden), `A_GRIP_L`, `A_GRIP_R` (Kinder von STEER), `A_FOOT_L`, `A_FOOT_R`, `A_BELT`, `A_EYE`.
- Materialnamen: `paint, glass, glass_dark, chrome, black_trim, tire, rim, light_head, light_tail, light_brake, light_blink_l, light_blink_r, light_reverse, interior_*, screen, plate`.

## Qualitäts- und Arbeitsregeln
- Keine Würfel/Zylinder als Endmodelle; gerundete Kanten, echte Materialstärken, PBR-Texturen (Albedo/Normal/ORM) selbst erzeugt (Blender/NumPy) oder nachweislich frei. Jede fremde Quelle in `docs/licenses/<paket>.md`.
- Keine Markenlogos, keine Nachbildung realer Automodelle 1:1; eigenes Design, plausible Kategorie.
- Budget iPhone: ≤ 1,5 Mio. Dreiecke sichtbar, ≤ 400 Draw Calls, ≤ 350 MB Texturspeicher, Erstdownload ≤ 60 MB gesamt.
- Jede Behauptung braucht einen Test oder Screenshot. Nicht Erreichtes ehrlich in `docs/handoff/<paket>.md` notieren.
- Diese Maschine: 4 CPU, keine GPU. Browser: `playwright` ist global verfügbar (`createRequire(import.meta.url)('playwright')`), Chromium mit `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`. Simulation im Test schrittweise (`__game.step(dt)`), nie auf Echtzeit-FPS prüfen.
- Lange Befehle im Hintergrund oder in Teile < 100 s; eigener Dev-Server-Port je Paket, am Ende beenden.
- Kein `git commit`/`push`, kein Hochladen, keine Änderung ausserhalb `bern-city/`.

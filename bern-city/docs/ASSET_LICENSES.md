# Lizenzen (Übersicht)
Einzelheiten in `docs/licenses/{character,city,interior}.md` und `docs/GEODATA_SOURCES.md`.

| Inhalt | Quelle | Bedingung |
|---|---|---|
| Gelände, Gebäudehöhen, Luftbild-Farben | swisstopo | Quellenangabe «© swisstopo» |
| Strassen, Wege, Bäume, Haltestellen | OpenStreetMap | ODbL, «© OpenStreetMap-Mitwirkende» |
| Figuren, Texturen, Gang und Stand | Microsoft Rocketbox Avatar Library | MIT, (c) 2020 Microsoft (`docs/licenses/rocketbox-LICENSE.md`) |
| Masse des Grundskeletts | MakeHuman MPFB2, nur Daten | CC0 |
| Schrift Inter | Rasmus Andersson | SIL OFL 1.1 |
| Boden- und Wandtexturen, Blätter der Pflanzen | Poly Haven (Liste unten), für das Spiel umgerechnet | CC0 |
| Fahrzeuge, Tram, Wohnung, Häuserteile, übrige Texturen, Animationen, Klänge | selbst erzeugt (`tools/`) | Projekt |
| three.js, Rapier, meshoptimizer, Vite, TypeScript | npm | MIT bzw. Apache-2.0 |

Fahrzeugmarken, Plakate und Ladenschilder sind erfunden. Neu in der letzten Runde und alle selbst erzeugt: Frisur der Spielfigur (`tools/character/hair.py`), Schaufensterbilder (im Shader, `src/world/material.ts`), Schwertlilien (`src/world/iris.ts`), Füllkörper der Häuser (`src/world/cores.ts`). Fremde Dateien kamen keine dazu. Keine Motion-Capture-Daten, keine Scans von Personen.

## Details of the city textures

Rule: only CC0 or self-made material is shipped. Reference photographs are for looking only and never leave `ref/`.

### Poly Haven: CC0 1.0 (public domain dedication)

- Statement: all Poly Haven assets are CC0, usable for any purpose without attribution. Licence page: https://polyhaven.com/license , text: https://creativecommons.org/publicdomain/zero/1.0/
- How verified: the licence page itself is refused by the network settings here. The statement was read in web search results quoting polyhaven.com/license and its FAQ. **Open the page once in a normal browser before release.**
- Retrieved 2027-01-01 through `api.polyhaven.com` and `dl.polyhaven.org`, 1K maps. Derived files: see docs/MATERIAL_PLAN.md. Sources are prepared in `ref/ready`; what is shipped is listed under "Self-made".

| Asset | Kind | Used for |
|---|---|---|
| [asphalt_02](https://polyhaven.com/a/asphalt_02) | texture | asphalt_old |
| [asphalt_pit_lane](https://polyhaven.com/a/asphalt_pit_lane) | texture | asphalt |
| [bark_brown_02](https://polyhaven.com/a/bark_brown_02) | texture | bark |
| [brown_planks_03](https://polyhaven.com/a/brown_planks_03) | texture | wood |
| [clay_roof_tiles_03](https://polyhaven.com/a/clay_roof_tiles_03) | texture | roof_tiles |
| [cobblestone_pavement](https://polyhaven.com/a/cobblestone_pavement) | texture | cobble |
| [concrete_layers_02](https://polyhaven.com/a/concrete_layers_02) | texture | concrete_board |
| [concrete_pavers](https://polyhaven.com/a/concrete_pavers) | texture | paving_blocks |
| [concrete_wall_008](https://polyhaven.com/a/concrete_wall_008) | texture | concrete_formed |
| [corrugated_iron_02](https://polyhaven.com/a/corrugated_iron_02) | texture | corrugated |
| [forest_leaves_03](https://polyhaven.com/a/forest_leaves_03) | texture | leaf_litter |
| [granular_concrete](https://polyhaven.com/a/granular_concrete) | texture | pavers |
| [gravel_concrete_02](https://polyhaven.com/a/gravel_concrete_02) | texture | washed_concrete |
| [gravel_floor_02](https://polyhaven.com/a/gravel_floor_02) | texture | gravel |
| [mud_forest](https://polyhaven.com/a/mud_forest) | texture | forest_floor |
| [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) | texture | concrete_smooth |
| [pine_bark](https://polyhaven.com/a/pine_bark) | texture | bark_pine |
| [sakura_bark](https://polyhaven.com/a/sakura_bark) | texture | bark_cherry |
| [white_stucco](https://polyhaven.com/a/white_stucco) | texture | plaster |
| [yellow_flower_mulch](https://polyhaven.com/a/yellow_flower_mulch) | texture | soil |
| [dandelion_01](https://polyhaven.com/a/dandelion_01) | model, only its leaf texture | lawn, meadow, plants |
| [fern_02](https://polyhaven.com/a/fern_02) | model, only its leaf texture | plants |
| [fir_tree_01](https://polyhaven.com/a/fir_tree_01) | model, only its leaf texture | leaves |
| [grass_bermuda_01](https://polyhaven.com/a/grass_bermuda_01) | model, only its leaf texture | lawn, meadow, plants |
| [grass_medium_01](https://polyhaven.com/a/grass_medium_01) | model, only its leaf texture | plants |
| [grass_medium_02](https://polyhaven.com/a/grass_medium_02) | model, only its leaf texture | lawn, meadow, plants |
| [nettle_plant](https://polyhaven.com/a/nettle_plant) | model, only its leaf texture | leaves (maple substitute), plants |
| [pine_tree_01](https://polyhaven.com/a/pine_tree_01) | model, only its leaf texture | leaves |
| [searsia_lucida](https://polyhaven.com/a/searsia_lucida) | model, only its leaf texture | leaves |
| [shrub_01](https://polyhaven.com/a/shrub_01) | model, only its leaf texture | leaves |
| [shrub_03](https://polyhaven.com/a/shrub_03) | model, only its leaf texture | leaves |
| [shrub_sorrel_01](https://polyhaven.com/a/shrub_sorrel_01) | model, only its leaf texture | lawn, meadow, plants (clover) |
| [tree_small_02](https://polyhaven.com/a/tree_small_02) | model, only its leaf texture | leaves |
| [weed_plant_02](https://polyhaven.com/a/weed_plant_02) | model, only its leaf texture | lawn, meadow, plants (dock) |

### ambientCG

Nothing used. Its home page (opened here) says the assets are free under the CC0 public domain licence, but the download host is refused.

### Wikimedia Commons: bird calls
Cut, filtered and joined into `public/audio/birds.mp3` by `tools/audio/birds.py`.

| File on Commons | Author | Licence |
|---|---|---|
| Turdus merula 2.ogg (blackbird) | Oona Räisänen (Mysid) | public domain |
| Joseph Sardin - Passer domesticus tschilp call.oga (house sparrow) | Joseph Sardin | CC0 1.0 |

### Self-made

- Self-made geometry of the district (facades, entrances, street furniture, bell tower, playground, Marabut fountain, arcade, pergola): `tools/city/modules.py`, `buildings.py`, `props.py`, `landmarks.py`, `ground.py`. Photographs listed in `docs/REFERENZ_ORT.md` were only looked at; no part of them is shipped. Shop signs are neutral words, no brands.
- Shipped ground and wall textures `public/textures/layers_{albedo,normal}.ktx2` (26 layers): 20 tiles made from the Poly Haven scans above, `foliage` is laid by script from leaves of searsia_lucida and tree_small_02, self-made are paint, metal, ballast, fabric, rubber (`tools/city/textures.py`, sources in `tools/city/generated`). Packed by `tools/city/pack_layers.mjs`.
- `public/textures/foliage.ktx2` (leaf masses and small plants): laid out by `tools/city/foliage.py` from the leaf textures of the Poly Haven plant models above (shrub_01, shrub_03, searsia_lucida, tree_small_02, fir_tree_01, pine_tree_01; plants as listed there). Outlines of the maple and plane leaves, blossoms and daisies are drawn by script.
- `public/textures/vegetation.ktx2` (far trees) is rendered from our own tree models by `tools/city/trees.py`; `public/textures/asphalt_wear.ktx2` (cracks, patches, stains) is drawn by `tools/city/ground_detail.py`; `public/textures/ground.png` comes from the project's own map data. `signs.png`: `tools/city/signs.py`.
- In `ref/ready`: slab joints of `pavers`, daisies and stalks in `plants.webp`, arrangement of blades and leaves.

### Other sources already in the project

Not checked again in this step; listed in `docs/licenses`:

- `docs/licenses/character.md`
- `docs/licenses/city.md`
- `docs/licenses/interior.md`

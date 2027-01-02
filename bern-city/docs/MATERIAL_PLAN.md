# Material plan

> State: switched in the game. The phone and the desktop load `public/textures/layers_{albedo,normal}.ktx2` with 26 layers (0 to 20 as below, then bark_pine, bark_cherry, foliage, meadow, forest_floor), made by `node tools/city/pack_layers.mjs 512`. `leaves.webp` and `trees.webp` were replaced by `foliage.ktx2` and `vegetation.ktx2` (`tools/city/foliage.py`, `trees.py`, `pack_veg.mjs`). Cracks, patches and stains of the asphalt come from `asphalt_wear.ktx2` (`ground_detail.py`). The sections below are the plan as written before.

Scanned ground and wall materials for the 21 texture layers of `src/world/material.ts`, leaf and plant atlases. Sources: Poly Haven only, all CC0 1.0. Made by `tools/city/scans.py`, `tools/city/scan_plants.py`, `tools/city/pack_layers.mjs`. Results lie in `ref/ready` (not in git, not in `public`); nothing in the game has been switched yet.

## Replacements for existing layers

Shader inputs: `<layer>` = layer of `uAlb` (albedo, sRGB) and of the normal array (rg normal, b roughness, a occlusion). Size = edge of the tile in metres, from the `dimensions` field of the Poly Haven API. Mean = mean albedo, linear rgb. KB = albedo + normal + orm as 1024 px JPEG.

| Layer | Material | Source | Licence | Size m | Mean albedo (linear) | Mean rough. | KB | Against the generated tile at walking height |
|---|---|---|---|---|---|---|---|---|
| 0 | concrete_board | [concrete_layers_02](https://polyhaven.com/a/concrete_layers_02) | CC0 1.0 | 2.0 | 0.355 / 0.340 / 0.306 | 0.822 | 379 | better: real board edges, blow holes and spalls. One spalled board repeats every 2 m; break it up with the weathering mask |
| 1 | concrete_smooth | [painted_plaster_wall](https://polyhaven.com/a/painted_plaster_wall) | CC0 1.0 | 2.0 | 0.385 / 0.368 / 0.330 | 0.895 | 471 | better: trowel and water marks instead of clouds and even dots |
| 2 | washed_concrete | [gravel_concrete_02](https://polyhaven.com/a/gravel_concrete_02) | CC0 1.0 | 2.1 | 0.300 / 0.272 / 0.228 | 0.753 | 1169 | better: real stones in matrix |
| 3 | plaster | [white_stucco](https://polyhaven.com/a/white_stucco) | CC0 1.0 | 2.0 | 0.700 / 0.682 / 0.641 | 0.881 | 413 | slightly better: no cloud repeat, fine open grain; difference small at 3 m and more |
| 4 | paint | generated, `tools/city/textures.py` | self-made | 1.0 | 0.852 / 0.852 / 0.852 | - | 183 | kept, see below |
| 5 | metal | generated, `tools/city/textures.py` | self-made | 1.0 | 0.400 / 0.416 / 0.429 | - | 154 | kept, see below |
| 6 | corrugated | [corrugated_iron_02](https://polyhaven.com/a/corrugated_iron_02) | CC0 1.0 | 2.7 | 0.225 / 0.222 / 0.210 | 0.515 | 518 | better: real profile and dirt |
| 7 | roof_tiles | [clay_roof_tiles_03](https://polyhaven.com/a/clay_roof_tiles_03) | CC0 1.0 | 2.6 | 0.205 / 0.088 / 0.050 | 0.85 | 764 | clearly better |
| 8 | asphalt | [asphalt_pit_lane](https://polyhaven.com/a/asphalt_pit_lane) | CC0 1.0 | 2.0 | 0.086 / 0.086 / 0.085 | 0.812 | 761 | better: no dark blotches repeating; grain is finer |
| 9 | asphalt_old | [asphalt_02](https://polyhaven.com/a/asphalt_02) | CC0 1.0 | 3.0 | 0.108 / 0.108 / 0.106 | 0.763 | 1115 | better: coarse worn stones; drawn cracks and blotches are gone. Cracks and patches must come from decals |
| 10 | pavers | [granular_concrete](https://polyhaven.com/a/granular_concrete) | CC0 1.0 | 2.0 | 0.292 / 0.280 / 0.255 | 0.818 | 665 | better surface; joints are our own, 50 x 50 cm half bond |
| 11 | paving_blocks | [concrete_pavers](https://polyhaven.com/a/concrete_pavers) | CC0 1.0 | 1.92 | 0.235 / 0.222 / 0.196 | 0.89 | 680 | better: worn edges, joint sand. PATTERN CHANGES to double-T interlocking blocks; where a site photo shows rectangular blocks keep the generated tile |
| 12 | cobble | [cobblestone_pavement](https://polyhaven.com/a/cobblestone_pavement) | CC0 1.0 | 2.5 | 0.172 / 0.165 / 0.148 | 0.943 | 537 | clearly better |
| 13 | gravel | [gravel_floor_02](https://polyhaven.com/a/gravel_floor_02) | CC0 1.0 | 2.0 | 0.300 / 0.282 / 0.240 | 0.763 | 1552 | better |
| 14 | ballast | generated, `tools/city/textures.py` | self-made | 2.0 | 0.169 / 0.147 / 0.128 | - | 895 | kept, see below |
| 15 | grass | [grass_medium_02](https://polyhaven.com/a/grass_medium_02), [grass_bermuda_01](https://polyhaven.com/a/grass_bermuda_01), [shrub_sorrel_01](https://polyhaven.com/a/shrub_sorrel_01), [dandelion_01](https://polyhaven.com/a/dandelion_01), [weed_plant_02](https://polyhaven.com/a/weed_plant_02) | CC0 1.0 | 1.6 | 0.086 / 0.111 / 0.033 | 0.836 | 1648 | better: no neon green, no clouds; seen in the game next to the 3D blades |
| 16 | soil | [yellow_flower_mulch](https://polyhaven.com/a/yellow_flower_mulch) | CC0 1.0 | 2.0 | 0.105 / 0.068 / 0.040 | 0.936 | 1300 | better: bark mulch and humus instead of even sticks; yellow petals of the scan removed by colour |
| 17 | wood | [brown_planks_03](https://polyhaven.com/a/brown_planks_03) | CC0 1.0 | 1.0 | 0.215 / 0.165 / 0.118 | 0.662 | 609 | better: real grain and weathering (planks about 12 cm) |
| 18 | fabric | generated, `tools/city/textures.py` | self-made | 0.25 | 0.750 / 0.750 / 0.750 | - | 884 | kept, see below |
| 19 | bark | [bark_brown_02](https://polyhaven.com/a/bark_brown_02) | CC0 1.0 | 0.9 | 0.120 / 0.102 / 0.078 | 0.901 | 1068 | better: real furrows |
| 20 | rubber | generated, `tools/city/textures.py` | self-made | 1.0 | 0.590 / 0.590 / 0.590 | - | 983 | kept, see below |

## Additional tiles (need a new layer or an exchange)

| Material | Source | Licence | Size m | Mean albedo (linear) | Mean rough. | KB | Remark |
|---|---|---|---|---|---|---|---|
| forest_floor | [mud_forest](https://polyhaven.com/a/mud_forest) | CC0 1.0 | 2.35 | 0.072 / 0.046 / 0.024 | 0.918 | 1286 | new: clearly better than soil under trees |
| leaf_litter | [forest_leaves_03](https://polyhaven.com/a/forest_leaves_03) | CC0 1.0 | 2.3 | 0.082 / 0.058 / 0.028 | 0.786 | 1362 | new: under hedges, autumn |
| bark_pine | [pine_bark](https://polyhaven.com/a/pine_bark) | CC0 1.0 | 2.0 | 0.135 / 0.092 / 0.062 | 0.707 | 927 | new: pine plates; bright resin marks darkened |
| bark_cherry | [sakura_bark](https://polyhaven.com/a/sakura_bark) | CC0 1.0 | 1.6 | 0.165 / 0.128 / 0.098 | 0.615 | 996 | new: smooth bark with lenticels, for cherry and young trees |
| concrete_formed | [concrete_wall_008](https://polyhaven.com/a/concrete_wall_008) | CC0 1.0 | 2.71 | 0.360 / 0.345 / 0.308 | 0.737 | 368 | new: formwork panels with tie holes |
| meadow | [grass_medium_02](https://polyhaven.com/a/grass_medium_02), [grass_bermuda_01](https://polyhaven.com/a/grass_bermuda_01), [shrub_sorrel_01](https://polyhaven.com/a/shrub_sorrel_01), [dandelion_01](https://polyhaven.com/a/dandelion_01), [weed_plant_02](https://polyhaven.com/a/weed_plant_02) | CC0 1.0 | 2.0 | 0.100 / 0.118 / 0.043 | 0.809 | 1310 | new: longer, yellower, dry stalks |

Kept generated layers: `paint` and `fabric`, `rubber` (plain surfaces, a scan adds nothing visible), `metal` (Poly Haven has no clean galvanised sheet with zinc spangle; all metal scans looked at are rusty, painted or patterned), `ballast` (no broken track ballast found that fits).

## Atlases

| File | Size | KB (now in public) | Replaces | Judgement |
|---|---|---|---|---|
| `textures/leaves.webp` | 2048 px, 4 x 4 cells | 808 (455) | `uLeaves`, same cell order, stem at the bottom centre | real leaf shapes and veins close up; from about 10 m only slightly better, because the crowns consist of few large cards. Crowns need more, smaller cards to gain from it |
| `textures/trees.webp` | as now | 232 (211) | `uSprites`, far trees | rendered by the unchanged `tools/city/trees.py model` from the new leaves; use only together with them (`veg.bin` stayed byte for byte the same) |
| `textures/plants.webp` + `plants.json` | 1024 x 768 px, 12 cells of 256 px | 192 (-) | new: ground cover cards (lawn tufts, tall grass, dandelion, clover, dock, fern, nettle, daisy) | not yet used or tested in the game; heights in the json are assumed typical sizes |

Leaf substitutes, because Poly Haven has no atlas of the real species: linden = leaves of shrub_03 (heart-shaped, serrated), birch and poplar = shrub_01, beech = tree_small_02, hedge (privet, hornbeam) = searsia_lucida, spruce = fir_tree_01, pine = pine_tree_01, **maple = nettle leaves, not a true maple leaf**. Colours are set by hand to usual leaf albedos (0.03 to 0.15). The full Poly Haven tree models are too heavy for a phone (fir_tree_01 7.8 million, pine_tree_01 17 million triangles).

## Ready for the phone: two KTX2 arrays

| File | Content | KB |
|---|---|---|
| `ktx2/layers_albedo_512.ktx2` | 21 layers, 512 px, 10 mip levels, UASTC + zstd, sRGB | 4612 |
| `ktx2/layers_normal_512.ktx2` | same, normal xy + roughness + occlusion, linear | 4739 |
| `ktx2/layers.json` | layer, tile, mean, scan yes/no | 2 |

- Today the phone downloads 63 JPEGs of 1024 px (15.3 MB), shrinks them to 512 px on the CPU and uploads uncompressed RGBA: 21 x 512 x 512 x 4 bytes x 1.33 x 2 = 59 MB of video memory. The arrays need 9.1 MB of download and 14 MB of video memory (ASTC 4x4 or BC7, 8 bit per pixel; calculated from the block size).
- Load with the `KTX2Loader` that `src/core/assets.ts` already sets up; it returns a `CompressedArrayTexture`. Then set repeat wrapping and anisotropy, and fill `TILE` from `layers.json`. Do not ask for mip maps, they are in the file.
- Checked in headless Chromium (software rendering): both files load as 512 x 512 x 21 with 10 levels, no GL error, all layers drawn correctly. Not checked: a real phone, and the game itself with these arrays. The game was checked with the 1024 px JPEGs.
- For the desktop: `node tools/city/pack_layers.mjs 1024` (not run), or the JPEGs.

## Colour and brightness

- Aerial photo (`raw/ortho10.tif` with `landcover.json`, medians of sunlit pixels, linear values of the picture as shown): roads .266/.270/.275, yards .279/.279/.270, paths .305/.305/.279, pavements .279/.279/.266, grass .122/.165/.070, beds .114/.147/.065, cobbled square .418/.418/.392.
- The picture is exposed and toned for viewing, so these are no albedos. Used from it: hue (asphalt neutral within 2 to 3 percent, lawn hue) and order (asphalt brighter than lawn, factor about 1.8). Assumed: absolute level from usual albedo ranges (worn asphalt .08 to .13, concrete .25 to .40, lawn around .10).
- Asphalt against lawn: aerial photo about 1.8, generated tiles about 0.4, new tiles 0.86 (asphalt) and 1.08 (old asphalt). A first version with .100/.130 came close to concrete in the sunlit game picture and was darkened to .086/.108.
- Vertex colours multiply the tile. If a layer looks wrong after the exchange, compare `mean` in the new `layers.json` with the old one and correct the tint, not the tile. The 3D grass blades near the camera are now slightly lighter than the lawn.

## Changes made to the scans

- All: mean colour set, large light and dark clouds flattened (they show the repeat), roughness range limited, metalness 0 (`metal` gets it in the shader).
- asphalt_old: put together from one crack-free strip with soft seams; broad bumps and gloss patches removed. pavers: granular_concrete has no joints, so joints, edges and slab shades are ours. concrete_board: turned by 90 degrees, boards vertical as now. bark: real size 1.0 m, shown at 0.9 m (10 percent smaller) because the trunk uv wraps at multiples of 0.45 m; knots covered with bark of the same scan, green tint reduced. soil: petals recoloured. grass and meadow: no fitting lawn scan exists (all are brown or full of leaves), so about 60,000 to 80,000 photographed blades, clover and weed leaves were laid by script; height, normal and occlusion come from their order. The daisies in plants.webp are drawn.
- Seams: step across the edge compared with the mean step inside, in the sources: 0.9 to 1.5; concrete_pavers 1.9 and 2.3, brown_planks_03 3.2 on one axis (a joint lies on the edge).

## Skies

No panorama was downloaded. The game draws its own sky with sun position, clouds and weather; a fixed panorama would contradict time and weather. Poly Haven has many CC0 `*_puresky` files if a reference is wanted.

## Blocked hosts

ambientCG: only the home page and the API answered; the download host `acg-download.struffelproductions.com` and `docs.ambientcg.com` are refused by the network settings, so **no ambientCG material was used**. `polyhaven.com` and `cdn.polyhaven.com` (web pages, previews) are refused as well; `api.polyhaven.com` and `dl.polyhaven.org` work.

## Exchange in short

1. Copy `ref/ready/textures/*_{albedo,normal,orm}.jpg` of the 21 layers and `ref/ready/textures/layers.json` to `public/textures` (drop-in; loaded in the game without errors, looked at there: asphalt, lawn, paving blocks, pavers, plaster, concrete, soil edge, leaves, trees; the others only as lit flat tiles), or the two KTX2 files with a change in `src/world/textures.ts`.
2. Copy `leaves.webp` and `trees.webp` together.
3. Decide paving_blocks per place (interlocking or rectangular).
4. Add large cracks, patches, stains and manholes as decals: the tiles are free of landmarks on purpose.

For tests with the dev server: a missing `packs/index.json` is answered with `index.html` and status 200, and `src/packs.ts` then stops with a JSON error. The comparison pictures were made with a 404 for this file.

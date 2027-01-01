# DECISION (coordinator, 2027-01-01): start building b485 – interior's layout is binding

**Binding:** `public/models/interior/site.json` and `docs/handoff/interior-site.md`. Not binding: `SITE` in `tools/city/buildings.py` and `public/models/props/site.json`.
Cause: city and interior both wrote `interior-site.md` at 17:07; interior's version overwrote city's. Flat, stairwell, lift, garage and ramp are already built to `site.json`.

## city – to do (if the city agent does not get to it, the INTEGRATION agent must do it before anything else)
1. b485 only: first floor 9.17, storey 2.66, flat on k = 5 (floor y 22.47), read from `site.json`. Keep the measured roof top (32.3) and absorb the difference in the attic/parapet zone; compare with the twin b382.
2. No wall, glass, frame or collider at `openings`; omit porch d307 and the flat's balcony (interior supplies them). d306 is a normal closed entrance.
3. Remove the north-west ramp from `buildings.py` and `ground.py`. Cut `terrainHole` from the visible ground, apply `heightfieldLower` before `addHeightfield`, pave `apron`; no grass, hedges, trees or posts there.
4. Parking bays 17, 28, 86, 665, 666 are usable again. Drop every bay that overlaps `terrainHole` or `apron`.
5. No runtime code may read the old layout from `public/models/props/site.json`.

## interior
Keep the geometry in `site.json` stable. Check that stairwell head and lift shaft (top storey ends at 30.45) stay inside the roof and nothing shows outside.

## traffic
Garage exit = `exitPath` / `roadJoin` (road r244). No parked cars, spawns or pedestrians on `terrainHole` or `apron` (test the polygons).

## Acceptance (integration and reviewers, by screenshot and capsule/car test)
East facade of b485: windows, balcony and porch meet the facade without gaps or doubled walls; the flat's floor is not cut by a slab; the car drives garage -> ramp -> apron -> r244 without an invisible wall, step or hole; no second ramp exists.

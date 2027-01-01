# Findings of the coordinator from combined runs (2027-01-01, 17:45–17:55)

Fix in your own package; if it is still open at integration, the INTEGRATION agent fixes it. Evidence was produced with `tools/shot.mjs`.

1. **interior – shader compile error with the world loaded (blocker).** `?q=high&t=7.5&d=2027-06-18&only=world,interior,character`, player in the living room: materials plain, stone, glass, sheer, mirror, print, leaf, frost, emit, lm0_floor_oak fail with `'textureCubeUV' : no matching overloaded function found` (`src/interior/materials.ts:73`). The block is guarded by `USE_ENVMAP` only; `textureCubeUV` exists only with `ENVMAP_TYPE_CUBE_UV`. Guard it and find out which non-PMREM environment is bound in that frame. The file was being edited during the run, so re-test first.
2. **city – triangles.** 6.58 M triangles, 439 draw calls for car + player next to b485 (quality high, trees not there yet). The iPhone budget is 1.5 M visible / 400 calls.
3. **city – ground edges.** Kerbs appear as bright light-blue strips without visible height; lawn/asphalt borders are jagged polygons; lawn has no blades at the edges. Thin white lines along panel joints (left of the kindergarten wall, gables).
4. **city – context buildings** have windowless concrete-textured walls and nearly black shaded sides.
5. **character** – stiff symmetric idle with both hands curled, staring eyes, collar gap at the neck, hair colour patch on the forehead strand.
6. **vehicle** – jagged gaps at the A-pillars seen from the cockpit; headlight beam clips to pure white close to the car.

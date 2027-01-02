#!/bin/bash
# Rebuilds the whole city from the survey data. Needs the Python environment (numpy, shapely, mapbox_earcut, opencv, Pillow, bpy) and node.
set -e; cd "$(dirname "$0")/../.."; python tools/city/prepare.py; for s in textures rooms signs buildings ground props; do [ $s = rooms ] && { [ -f public/textures/rooms.jpg ] || { for i in 0 1 2 3 4 5 6 7; do python tools/city/rooms.py $i; done; python tools/city/rooms.py pack; }; continue; }; echo "== $s"; python tools/city/$s.py; done
python tools/city/export.py; node tools/city/pack.mjs; python tools/city/trees.py model; python tools/city/trees.py place; python tools/city/far.py; python tools/city/ground_detail.py; node tools/city/pack_veg.mjs glb tex wear; node tools/city/clear_lanes.mjs
# Material layers and the foliage atlas come from the photographed CC0 sources (docs/ASSET_LICENSES.md) and are made separately: scans.py, foliage.py, pack_layers.mjs.

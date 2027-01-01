#!/bin/sh
# The two swissSURFACE3D tiles covering the northern 150 m of the context (fetch_raw.py las only takes *-1199).
cd "$(dirname "$0")/../../raw"
for k in 2595-1200 2596-1200; do f=swisssurface3d_2023_${k}_2056_5728.las.zip
 [ -f $f ] || { curl -sf --retry 3 -o $f.part https://data.geo.admin.ch/ch.swisstopo.swisssurface3d/swisssurface3d_2023_$k/$f && mv $f.part $f; }; done; ls -la *.las.zip

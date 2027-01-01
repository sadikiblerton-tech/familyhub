#!/bin/bash
# All light bakes, one after the other (run in background). bake.sh <groups> ; arguments: "0 1"
cd "$(dirname "$0")/../.."
for g in ${1:-0 1}; do for l in sky sun lamp; do
  python tools/interior/bake.py $l $g lm ${2:-48}; python tools/interior/bake.py $l $g vtx ${3:-64}
  [ $g = 0 ] && python tools/interior/bake.py $l 0 door ${3:-64}
done; done; echo FERTIG

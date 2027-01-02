#!/bin/bash
# All light bakes, one after the other (run in the background). bake.sh [all|vtx] ; lightmaps only depend on walls and large furniture
cd "$(dirname "$0")/../.."
source /home/user/venv-bern/bin/activate
B="python tools/interior/bake.py"
if [ "${1:-all}" = all ] || [ "$1" = lm ]; then $B sky 0 lm 80; $B sun 0 lm 40; $B lamp 0 lm 24; for l in sky sun lamp; do $B $l 1 lm 32; done; fi
[ "$1" = lm ] && echo FERTIG && exit
$B sky 0 vtx 96; $B sun 0 vtx 48; $B lamp 0 vtx 32; for l in sky sun lamp; do $B $l 0 door 64; $B $l 1 vtx 48; done; echo FERTIG

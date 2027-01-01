#!/bin/bash
# shot.sh glb prefix views width samples cols [clay] [scale]
source /home/user/venv-bern/bin/activate; D=$(dirname $0); cd /home/user/familyhub/bern-city/test-out/vehicle
python ../../tools/vehicle/render.py $1 $2 $3 $4 $5 "$7" ${8:-1} 2>&1 | grep -iE "error|Trace" ; python ../../tools/vehicle/sheet.py $2 $3 $6

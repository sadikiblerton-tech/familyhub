#!/bin/bash
# run.sh <script.js> [window.SHEET json] [out.png] [url extras]: runs a stage script on the dev server at :5900
cd "$(dirname "$0")/../.." || exit 1; T=test-out/integration/_run_$$.js; { echo "window.SHEET = ${2:-{\}};"; cat "tools/gameplay/$1"; } > $T
node tools/shot.mjs --serve ${SERVE:-http://127.0.0.1:5900} --url "?sandbox&q=performance&t=11$4" --evalfile $T --timeout 115 ${3:+--size 1600x1100 --out test-out/integration/$3 --frames 0 --hud 0} | sed 's/","/"\n"/g' | cut -c1-230; rm -f $T

#!/bin/bash
# try.sh <eval.js> [out.png] [url extras] [size]: runs a snippet in the full game; the snippet sees T = module tools/gameplay/play.js
cd "$(dirname "$0")/../.." || exit 1; F=test-out/integration/_try_$$.js; { echo "const T = await import('/tools/gameplay/play.js'); const { P, I, G, V, M, tick, until, go, goW, drive, enter, leave, setup, pass, report, cam, loc } = T;"; cat "$1"; } > $F
node tools/shot.mjs --serve ${SERVE:-http://127.0.0.1:5900} --url "?q=performance&t=7.5&d=2026-06-18$3" --evalfile $F --timeout ${TO:-500} ${2:+--size ${4:-1280x720} --out test-out/integration/$2 --frames 2} | sed 's/","/"\n"/g; s/},{/},\n{/g' | cut -c1-500; rm -f $F

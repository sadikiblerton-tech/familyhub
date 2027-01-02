# Cuts single bird calls out of two public domain recordings (docs/ASSET_LICENSES.md) and writes public/audio/birds.mp3.
# usage: python -I tools/audio/birds.py <folder with the two originals>; prints the table for src/audio/birds.ts
import subprocess, sys, numpy as np
SR = 32000; D = sys.argv[1]
CUTS = [('blackbird', 'Turdus_merula_2.ogg', [(1.42, 3.21), (6.83, 8.88), (13.82, 15.94), (21.69, 23.38)]), ('sparrow', 'Joseph_Sardin_-_Passer_domesticus_tschilp_call.oga', [(0.10, 0.75)])]
out = [np.zeros(SR // 10, 'f4')]; at = 0.1; table = {}
for name, f, cuts in CUTS:
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{D}/{f}', '-af', 'highpass=f=1300:p=2,highpass=f=1300:p=2,afftdn=nr=24:nf=-45', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True)
    x = np.frombuffer(r.stdout, '<f4')
    for a, b in cuts:
        y = x[int(max(0, a - .04) * SR):int((b + .18) * SR)].copy(); n = int(.03 * SR); m = int(.15 * SR)
        y[:n] *= np.linspace(0, 1, n); y[-m:] *= np.linspace(1, 0, m) ** 2; y *= .7 / np.abs(y).max()
        table.setdefault(name, []).append([round(at, 3), round(len(y) / SR, 3)]); out += [y, np.zeros(SR // 5, 'f4')]; at += len(y) / SR + .2
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '64k', 'public/audio/birds.mp3'], input=np.concatenate(out).astype('<f4').tobytes(), check=True)
print(table)

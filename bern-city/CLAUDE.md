# BERN CITY – Arbeitshinweise
Realistisches Browserspiel (iPhone und Desktop), 1:1-Nachbau des Tscharnerguts in Bern-Bethlehem. Die Next.js-App im Ordner darüber hat nichts damit zu tun.

**Zuerst lesen:** `docs/ARCHITECTURE.md` (verbindlicher Vertrag), `src/core/types.ts`, `docs/BRIEF.md` (Auftrag), dann `docs/PROGRESS.md` und `docs/KNOWN_ISSUES.md`. Je Modul gibt es `docs/handoff/<paket>.md`.

## Befehle
- `npx vite` Entwicklungsserver (kein Hot Reload; nach neuen Dateien in `src/*/index.ts` oder Änderungen unter `tools/` neu starten, der Server hält sie im Speicher)
- `npx tsc --noEmit`, `npx vite build`, danach `npm run build` und `python pack.py` (Auslieferung in Paketen nach `out/`, für den Testlink)
- `node tools/playtest.mjs [--serve URL] [--only weg,fahrt,wand,hang,eng,abbruch,tram,wetter,handy,speichern,hintergrund,touch]` Spieltest mit PASS/FAIL
- `node tools/shot.mjs` Einzelbild; `tools/gameplay/try.sh <snippet.js> bild.png` Ausprobieren im ganzen Spiel
- Assets: `tools/{geo,city,interior,vehicle,character}`; Python über `/home/user/venv-bern`

## Regeln
- Module getrennt halten; Zugriff nur über `ctx.systems.get(id)` und die Typen in `core`.
- Code-Kommentare englisch, Texte für Spieler deutsch mit «ss».
- Keine fremden Assets ohne geklärte Lizenz (`docs/ASSET_LICENSES.md`). Nichts erfinden, was als echter Ort ausgegeben wird.
- Figur nie ausblenden oder versetzen, um eine Animation zu sparen.
- Bilder selber ansehen, Messwerte nur nennen, wenn sie gemessen wurden. Flüssigkeit auf dem Handy geht vor neuen Effekten.

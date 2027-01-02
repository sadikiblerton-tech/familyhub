# Übergabe: integration
## Vorhanden
- `src/gameplay/`: `index.ts` (System `gameplay`, Kapitel, Auto, Speichern, Rand), `entry.ts` (Ein-/Aussteigen), `track.ts`, `path.ts`, `belt.ts`, `route.ts` (Wegsuche), `nav.ts` (Navigation), `phone.ts`.
- `src/sim/contact.ts` Bodenschatten, `src/vehicle/trim.ts` A-Säule, `src/core/packs.ts` Paketlader.
- `tools/playtest.mjs` und `tools/gameplay/*` (Testbibliothek `play.js`, Bilder `try.sh`, `run.sh`), `tools/city/clear_lanes.mjs`, `tools/pack_build.py`.

## API
`const G = ctx.systems.get('gameplay')`
- `G.begin(frisch)`, `G.chapter`, `G.car`, `G.router`
- `G.entry`: `enter(car): Promise<string | null>` (Text = Grund der Ablehnung), `exit(): string | null`, `place(car)`, `reset()`, `state`, `driving`, `busy`, `probe` (Messwerte)
- `G.nav`: `start(ziel)`, `stop()`, `search(text)`, `places`, `route`
- `G.phone`: `open`, `toggle()`, `show(app)`
- `game.hold`: Funktion, die das Spiel anhält, solange sie `true` liefert (Kacheln laden)

## Geändert bei anderen Paketen
Spielfigur (`puppet`, `hideHead`, `grip`), Karte (`paint`, `route`), UI (`overlay`), Innenspiegel (Bild stand auf dem Kopf, Seiten vertauscht), Haltefunktion am Hang, Lenkrad höchstens 9 rad/s, Voreinstellung `performance`, Flotte mit Blickfeldprüfung, Masten und Bäume aus den Fahrspuren.

## Geprüft
`node tools/playtest.mjs`, Ergebnisse in `docs/TEST_RESULTS.md`. Angesehen: Bilderreihen Ein- und Aussteigen, Cockpit, Strasse, Handy (Desktop und 852x393), Ostfassade b485 aus etwa 30 m.

## Offen
Siehe `docs/KNOWN_ISSUES.md`. Kein Geldsystem. Nichts auf einem echten Gerät geprüft.

# Handoff: engine

Stand: lauffähig, im Headless-Chromium (SwiftShader, Software-GPU) geprüft. Nicht auf einem iPhone, nicht auf echter GPU, Ton nicht angehört.

## Was es gibt

| Bereich | Dateien |
|---|---|
| Start, Schleife, Registrierung | `index.html`, `src/main.ts`, `src/core/game.ts`, `src/core/registry.ts` |
| Assets, Qualität, Einstellungen, Spielstand | `src/core/{assets,quality,settings,save}.ts` |
| Physik | `src/physics/physics.ts` |
| Himmel, Licht, Wetter, Bildaufbau | `src/render/*.ts` |
| Kamera | `src/render/camera.ts` |
| Eingabe | `src/input/{input,touch}.ts` |
| Oberfläche | `src/ui/*` |
| Ton | `src/audio/{audio,synth,synth.worker}.ts` |
| Testszene | `src/core/sandbox.ts` (`?sandbox`) |
| Werkzeuge | `tools/shot.mjs`, `tools/engine/check.js`, `tools/engine/gen_noise.mjs` |
| Statische Dateien | `public/engine/` (Basis-Transcoder, Rauschtextur) |

## Schnittstellen für andere Pakete

1. **Registrierung**: `src/<world|interior|vehicle|character|sim|game>/index.ts` mit `export function createSystems(): ISystem[]`. Vorhandene Dateien werden in dieser Reihenfolge geladen. Ein Fehler in `init`, `update` oder `fixedUpdate` wird in `__game.stats().errors` gemeldet und stoppt die anderen nicht; nach 120 Fehlern in Folge wird die Methode abgeschaltet.
2. **Licht-Einheiten**: 1 = 5 klx. Sonne mittags ≈ 20, weisse Fläche in der Sonne ≈ 6, Himmel ≈ 1. Strassenlaterne am Boden 0.15–0.4, Innenraum 0.8–2, Fenster `emissive` 0.3–1, LED 3–10. Die Belichtung regelt die Engine. Keine eigenen DirectionalLights mit Schatten.
3. **Nässe und Schnee**: `ctx.env.registerWet(mat, { puddles: true })` setzt `defines`. Nach `mat.clone()` erneut aufrufen. Objekte, die Regen nicht abhalten sollen: `userData.noHeight = true`.
4. **Innenräume**: `(ctx.env as Environment).addIndoorVolume({ center, half, heading, sky, ambient })`, höchstens 10 gleichzeitig. `env.interior` steuert Belichtung und Ton.
5. **Kamera**: `ctx.get<CameraSystem>('camera')`: `setSubject(CameraSubject)`, `setMode`, `snap(heading)`, `yaw`, `moveDir(x, y, out)`, `shot({ pos, look, fov, blend, drift })`, `play(Shot)`, `release(blend)`, `kick(0..1)`. Für `cockpit` und `hood` muss das Subjekt `eye` und `hood` liefern.
6. **Figur bewegen**: `(ctx.physics as Physics).moveCharacter(ctl, collider, want, filter)` statt `ctl.computeColliderMovement`. Rapier verliert sonst an Dreieckskanten einzelne ganze Schritte (gemessen 2 bis 5 von 240, sichtbar als Ruckler). Mit der Hilfsfunktion 0 bis 2 leicht verkürzte Schritte, Strecke 5.997–5.999 m statt 5.877–5.949 m (Soll 6).
7. **Interpolation**: `physics.interpolated(body, pos, quat)` in `update()`; nach Teleport `resetInterpolation(body)`. Neue Collider sind erst nach einem Physikschritt für Strahlen sichtbar.
8. **HUD**: `(ctx.ui as Ui).setVehicle({ kmh, gear, blinkL, blinkR, lights } | null)`, `setReticle`, `hideHud`.
9. **Modi**: `ctx.input.mode` direkt setzen (`foot`, `drive`, `cutscene`); für Menüs `game.pushMode` / `popMode`.
10. **Ton**: `audio.play(name, pos, gain, rate)`, `audio.loop(id, name)`. Namen in `src/audio/synth.ts`.
    Einzeln: `footstep_<Surface>`, door_open, door_close, car_door_open, car_door_close, belt_pull, belt, belt_release, blinker, lock, unlock, starter, horn, thunder, lift_bell, lift_door, switch, key, cloth, impact, splash, shutter.
    Dauernd: engine, engine_load, engine_electric, tyre, tyre_wet, tyre_gravel, skid, wind, airflow, rain, rain_roof, birds, crickets, city, tram, lift, garage_door, coffee, alarm, room, garage_room.
11. **Spielstand**: `serialize` / `deserialize` je System, automatisch jede Minute und beim Verlassen, aber erst nach Spielbeginn. In `?manual` und `?sandbox` aus.
12. **Geometrie**: Keine Fasen von wenigen Millimetern über 100 m Länge in einem Stück. Solche Splitterdreiecke erschienen in SwiftShader als Punktlinie durch davorstehende Objekte; Ursache war die Gehwegplatte der Testszene, mit unterteilten Quadern ist sie weg.

## Testen

`node tools/shot.mjs --help`. Abfrage: `?sandbox ?manual ?q=performance|balanced|high|ultra ?t=14.5 ?d=2026-12-18 ?w=rain ?only=world,vehicle`.

`node tools/shot.mjs --size 640x360 --url '?sandbox&q=performance&t=12' --evalfile tools/engine/check.js` führt die Funktionsprüfung aus. Letzter Lauf: alle Zeilen OK. Die Meldung `bad.update: absichtlich` gehört zum Test.

## Ehrlich: was fehlt oder schwach aussieht

- **Leistung unbekannt.** Bildrate, Speicher und Wärme auf iPhone und Desktop sind nicht gemessen. Dynamische Auflösung ist geschrieben, aber nicht unter echter Last geprüft.
- **Zeichenaufrufe**: Testszene 1532 (high) und 1117 (balanced), über dem Budget von 400. Ihre Fassade besteht aus Einzelteilen und jede Schattenkaskade zeichnet erneut. Pakete müssen zusammenfassen oder instanzieren.
- **Ton** nur als Zahlen geprüft (Spitze, Gleichanteil, Nahtstelle), nicht gehört.
- **Nur Chromium.** Safari/WebKit und Gamepad sind ungetestet, ebenso KTX2- und meshopt-Dateien im Lader.
- **Wolken** türmen sich gegen den Horizont zu Säulen und wirken bei «Klar» noch zu regelmässig.
- **Nacht** abseits der Laternen im Vordergrund sehr dunkel, der Himmel bei Regen gleichmässig grau.
- **Nebel** tagsüber eher grau als hell. **Pfützen** mit etwas harten Rändern. **Schnee** liegt als dünne Farbschicht ohne Dicke, Bordsteinkanten bleiben dunkel.
- **Schatten** dicht am Kontaktpunkt haben noch einen schmalen hellen Saum.
- **Spiegelungen** nur aus dem Bild (SSR) und vom Himmel: Fenster und Chrom zeigen keine Nachbargebäude ausserhalb des Bildes.
- Figur und Gebäude der Testszene sind Platzhalter, keine Spielgrafik. Im echten Quartier wurde das Licht noch nicht beurteilt.

# Animationssystem

Alle Bewegungen sind berechnet, es gibt keine Motion-Capture-Daten. `tools/character/anim.py` erzeugt die Clips aus Gang-Kenngroessen (Schrittlaenge, Standphasenanteil, Becken-, Knie- und Armwinkel aus der veroeffentlichten Ganganalyse) und Schluesselposen mit Zwei-Knochen-IK. Ergebnis: `public/models/character/anims.json` und `anims.bin`.

## Konventionen
Meter, y oben, Figur schaut nach +Z, links = +X. Kurs h: vorwaerts = (sin h, 0, cos h). Knochennamen wie in der Unreal Engine (`pelvis`, `spine_01`, `thigh_l`, `hand_r`, `index_01_l`). In der Bindepose ist jeder Knochen achsparallel zur Welt (Identitaet), dadurch passen alle Clips auf alle Personen; Laengen skalieren mit der Beckenhoehe.

## Ablauf je Bild (`CharacterRig.update`)
1. **Blend Space**: benachbarte Gangarten werden nach der echten Geschwindigkeit gemischt, phasengleich ueber eine gemeinsame Schrittphase. Schrittlaenge und Kadenz folgen dem Tempo.
2. **Fussabdruecke**: in der Standphase liegt der Fuss fest in der Welt. In der Schwungphase zielt er auf den Landepunkt aus Tempo und Kurve, mit Bodenhoehe aus `physics.groundAt`. Auf Stufen rutscht der Landepunkt bis 15 cm, bis die Sohle auf einer Stufe steht.
3. **Stehen**: Atmung, Gewichtsverlagerung (erste Variation nach 3 bis 7 s, dann alle 4 bis 13 s), Umsehen; beim Drehen am Ort werden die Fuesse einzeln umgesetzt.
4. **Aktionen**: Ebene `full` oder `upper`, mit Ueberblendung. Folgeclips automatisch: `sit_down` -> `sit_idle`, `lie_down` -> `lie_idle`, `phone_out` -> `phone_use`.
5. **Vorgaben von aussen**: Becken, Wirbelsaeule, Haende, Fuesse.
6. **Blick**: Augen zuerst, dann Kopf, dann Oberkoerper. Lidschlag und Gesichtsmorphs.
7. **IK**: Beine mit Scharnierachse am Knie (nie ueberstreckt), Arme mit Ellbogenpol.

`rig.cheap = true` laesst Fussabdruecke, Blick und Bodenabfragen weg (Passanten ab 23 m).

## Clips
Gangarten: walk_slow, walk, walk_fast, jog, run, sprint, walk_back, strafe_l, strafe_r, stairs_up, stairs_down.
Aktionen: idle, idle_shift, idle_look, pockets, phone_out, phone_use, phone_call, coffee_hold, drink, watch, jacket, reach, door_open, pickup, sit_down, sit_idle, stand_up, lie_down, lie_idle, get_up, jump, air, land, wave, drive.

Masse fuer Requisiten: Sitzflaeche 0.45 m, Becken 0.40 m hinter dem Standpunkt. Liegeflaeche 0.50 m; Standpunkt vor der Bettkante, Kopf liegt Richtung -X der Figur, Becken bei (-0.42, -0.55). Fuer andere Hoehen `setPelvis` verwenden.

## Neue Clips
In `anim.py` mit `clip(name, [(zeit, pose), ...], loop, upper)` ergaenzen, `/home/user/venv-bern/bin/python tools/character/anim.py`, danach `node tools/character/test.mjs`.

# Handoff: vehicle

Details of toolchain, node names and materials: `docs/VEHICLE_SYSTEM.md`.

## API

```ts
import { VehicleSystem, Vehicle, Tram, TRAM, SPECS, COLORS } from '../vehicle/index';
const V = ctx.get<VehicleSystem>('vehicles');
const car = await V.spawn('kombi', x, y, z, heading, { player: true });            // the player's Alvera
const ai  = await V.spawn('hatch'|'sedan'|'suv'|'van'|'bus', x, y, z, h, { color: '#8a8f94', metallic: .7, kinematic: true });
V.player; V.list; V.nearest(pos, 4, filter?); V.remove(car);
```

- **y is the ground height** (model origin is at the contact patch). Kinds without `color` get a random realistic colour; the bus is red.
- **Entering** (hero package): `car.setLocked(false)` -> walk to `A_ENTRY` -> hand on `A_HANDLE_OUT` -> animate `car.door('DOOR_FL', 0..1)` each frame (the car plays open/close sounds) -> sit at `A_SEAT`, feet `A_FOOT_L/R` -> `A_PULL_IN` closes -> belt `A_BELT` to `A_BUCKLE`, `car.belt = true` -> hands on `A_GRIP_L/R` (children of the rotating wheel) -> `car.engineOn = true` -> `V.setDriver(car)`. Leaving: `V.setDriver(null)`, `car.engineOn = false`.
- `setDriver(car)` sets the camera subject and the HUD and, while `ctx.input.mode === 'drive'`, reads `input.drive` plus the actions handbrake, lights, horn, blinkL, blinkR. Reverse: hold the brake at standstill. Without a driver write `car.controls` yourself (steer + = right).
- **Traffic**: `kinematic: true`, then once per fixed step `ai.pose(x, y, z, heading, speed, steerRad(+left), dt, pitch, roll)`. It sets wheels, brake lights, body lean. On being hit it turns dynamic by itself and calls `ai.onHit(impulseNs)`; go back with `ai.setKinematic(true)`. Blinkers: `ai.lights.blinkL`. Lamps at night: `ai.lights.head = 1`.
- **Bus**: `bus.busDoors = 0..1`, `bus.sign.set('12', 'Zentrum Paul Klee')`.
- **Tram**: `const t = await V.spawnTram(); t.follow(d => pointOnTrack(s - d), speed, dt)` per fixed step, `d` = metres behind the tram front (0..31.5), point on rail height. `t.doors`, `t.lights`, `t.setDestination(line, text)`. Doors are on the right side only. Contact wire height of the model: 5.55 m.
- Others: `car.cruise` (km/h or null), `car.limit` (shown on the cluster), `car.dirt`, `car.wash()`, `car.setColor()`, `car.horn()`, `car.phys` (wheels, slip, surface, abs/tcs/esc flags, battery), `car.screens.mapPainter` (navigation drawing on the centre screen).

## Files

`public/models/vehicles/{kombi,hatch,sedan,suv,van,bus,tram}{,_lod1,_lod2}.glb` (about 9 MB together). LOD0/1/2 triangles: kombi 116k/24.5k/5.0k, hatch 29k/11k/4.1k, sedan 29k/11k/4.2k, suv 29k/11k/4.2k, van 28k/10k/3.9k, bus 30k/11k/4.1k, tram 41k/15k/4.9k. No foreign assets, so there is no licence file.

## How it was tested

- `node tools/vehicle/test.mjs`: 83/83 (all six kinds, ideal flat ground). Kombi 0-100 km/h 9.3 s, 100-0 in 38.2 m, full-lock turn at 90 km/h rolls 3.6 degrees without tipping, all wheels loaded, 0.26 mm creep in 10 s on a 10 % slope.
- `tools/vehicle/webtest.js` in headless Chromium (sandbox scene, SwiftShader): nodes, driving, steering, braking, doors, tailgate, nearest, save/load, kinematic pose, impact, driver hand-over.
- Cycles renders and in-engine pictures by day, at night and in rain, looked at and corrected over several rounds.

## Honest gaps

- Never driven by hand, never run on a real GPU or an iPhone: frame rate, feel, and the mirrors in motion are unknown. Kombi LOD0 needs 59 draw calls, traffic cars 50-59, 7 from LOD1 on.
- Sound was not listened to; only the calls exist. Cars only react to impacts physically: no dents, broken glass or damage.
- Working mirrors (`mirror.ts`) render only in the cockpit, one per frame; left and centre were checked in a still picture, not in motion, and the own car body is not visible in them.
- Traffic cars at 1-2 m show slight ripples along panel edges on light paint (triangle budget). The kombi has a few ragged edges at the A-pillar seen from inside, and the front edge of an open door is not fully closed.
- Bus has one rigid body and no kneeling; tram wheels do not turn with the bogies, and the tram is always kinematic (it does not derail or react to hits).
- Headlamp cones have no asymmetric cut-off pattern and cast no shadows. Only the player's car lights the scene; other cars use a light patch on the road, which looks wrong on slopes.
- The bonnet has a node but no engine bay and must stay closed.
- The LODs switch without cross-fade.

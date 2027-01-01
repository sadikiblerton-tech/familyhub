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

// Capsule test: bed -> flat door -> lift -> garage -> car. Run with
// node tools/shot.mjs --url '?t=7.5&d=2026-06-18&only=interior,character&q=performance' --evalfile tools/interior/walk.js --out test-out/interior/walk.png --port 5277
const I = ctx.get('interior'), P = ctx.get('player'), cam = ctx.get('camera'); cam.setFree(false); const log = []; let T = 0, maxDy = 0, lastY = P.position.y; const ui = ctx.ui;
const loc = () => I.group.worldToLocal(P.position.clone()), fmt = () => { const q = loc(); return `${q.x.toFixed(2)}/${q.y.toFixed(2)}/${q.z.toFixed(2)} ${I.zone}`; };
const tick = async (n = 1) => { for (let i = 0; i < n; i++) { const y0 = P.position.y; game.simulate(1 / 30); T += 1 / 30; maxDy = Math.max(maxDy, Math.abs(P.position.y - y0)); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); } };
const until = async (f, s, what) => { const t0 = T; while (!f() && T - t0 < s) await tick(); const ok = f(); log.push(`${ok ? 'OK ' : 'FEHLER'} ${what} ${(T - t0).toFixed(1)} s  ${fmt()}`); return ok; };
const go = async (x, z, what, speed = 1.3) => { let r = null; P.walkTo(I.world(x, P.position.y, z).clone(), { speed }).then((ok) => { r = ok; }); await until(() => r !== null, 60, what); if (r !== true) log.push('FEHLER Ziel nicht erreicht: ' + what); return r; };
const wake = I.wakeUp(); let woke = false; wake.then(() => { woke = true; }); await until(() => woke && P.enabled, 30, 'aufwachen');
await go(7.3, 58.6, 'Bett -> Schlafzimmertür'); await go(6.0, 58.65, 'durch die Schlafzimmertür'); await go(5.4, 60.2, 'Flur'); 
await go(5.4, 64.35, 'vor der Wohnungstür'); const D = I.doors.get('D_FLAT'); D.set(true, P); await until(() => D.open === 1 && !D.moving, 5, 'Wohnungstür offen'); await go(5.4, 65.9, 'Treppenhaus'); await go(4.7, 66.6, 'vor dem Lift');
I.lift.place(2); I.lift.call(7); await until(() => I.lift.level === 7 && I.lift.door > 0.98, 60, 'Lift kommt (von E)'); await go(3.0, 66.6, 'in die Kabine'); const y5 = P.position.y; maxDy = 0;
I.lift.call(0); await until(() => I.lift.level === 0 && I.lift.door > 0.98, 90, 'Fahrt zur Tiefgarage'); log.push(`max. Hub je Bild ${maxDy.toFixed(3)} m, Weg ${(y5 - P.position.y).toFixed(2)} m, Kabine-Füsse ${(P.position.y - I.lift.y).toFixed(3)}`);
await go(4.9, 66.6, 'aus der Kabine'); await go(5.1, 67.3, 'zur Korridortür'); const L = I.doors.get('D_LOBBY'); L.set(true, P); await until(() => L.open === 1 && !L.moving, 5, 'Korridortür offen'); await go(5.2, 69.0, 'Korridor'); await go(10.2, 69.0, 'vor der Garagentür'); const G = I.doors.get('D_GARAGE'); G.set(true, P); await until(() => G.open === 1 && !G.moving, 5, 'Garagentür offen'); await go(12.2, 69.0, 'Garage');
const car = I.anchors.player_car, c = I.group.worldToLocal(new P.position.constructor(...car.pos)); await go(c.x, c.z + 1.35, 'neben das Auto'); log.push(`Abstand zum Auto ${P.position.distanceTo(new P.position.constructor(...car.pos)).toFixed(2)} m`);
// ramp on foot, through the garage door
await go(19.2, 66, 'Fahrgasse'); await go(19.2, 56, 'vor dem Tor'); I.setGarage(1); await until(() => I.garageOpen === 1, 12, 'Tor offen'); await go(19.2, 49, 'Rampe unten'); await go(19.2, 40, 'Rampe Mitte'); await go(19.2, 33, 'Rampe Mitte 2'); await go(19.2, 26.5, 'Rampe oben'); log.push('Höhe oben ' + P.position.y.toFixed(2));
// stairs: flat to ground floor on foot
P.teleport(I.world(6.0, 22.47, 66.6).clone(), 0); I.zone; for (let k = 5; k > 4; k--) { const y = 9.17 + 2.66 * k; await go(7.2, 65.9, 'Treppe ' + k); await go(10.4, 65.9, 'Lauf ab ' + k); await go(10.4, 67.3, 'Podest ' + k); await go(7.2, 67.3, 'Lauf 2 ' + k); log.push('Höhe ' + P.position.y.toFixed(2) + ' soll ' + (y - 2.66).toFixed(2)); }
return log;

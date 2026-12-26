import assert from 'node:assert/strict';
import { createRobot, bench, derive, DEFAULTS, OBSTACLES, overlap, FIELD, wrap } from './src/physics.js';
const c = { ...DEFAULTS }, d = derive(c), deg = 180 / Math.PI;
assert.ok(Math.abs(d.driveRatio - 2.625) < 1e-9 && Math.abs(d.turretRatio - 25 / 3) < 1e-9);
assert.ok(Math.abs(d.speedFree - 2.385) < .01 && Math.abs(d.turretFree * deg - 42.86) < .1);
const b = bench(c); console.log(d, b);
assert.ok(b.forward.top < d.speedFree * c.battery / 12 && b.forward.top > .8 * d.speedFree && b.strafe.top < b.forward.top);
assert.ok(bench({ ...c, servo: 'ultra' }).t90 < b.t90 && bench({ ...c, mass: 19 }).forward.rise > b.forward.rise);
for (const servo of ['balanced', 'ultra']) for (const servoVolts of [5, 6, 7.4]) { const q = { ...c, servo, servoVolts }, m = bench(q); assert.ok(m.turret.top > .9 * derive(q).turretFree); console.log(servo, servoVolts, (m.turret.top * deg).toFixed(0), m.t90.toFixed(2), m.t180.toFixed(2)); }
// 向き: 前=+x, 左=+y, 左旋回=+
for (const [i, f] of [[{ f: 1, l: 0, t: 0 }, s => s.vx], [{ f: 0, l: 1, t: 0 }, s => s.vy], [{ f: 0, l: 0, t: 1 }, s => s.yaw]]) { const r = createRobot(c); r.advance(1, i); assert.ok(f(r.state) > .5); }
// 狙い: 可動範囲の中で合う / 止まった車体
{ const r = createRobot(c); r.advance(6, { f: 0, l: 0, t: 0, aim: 2.5 }); assert.ok(Math.abs(wrap(2.5 - r.state.h - r.state.turret)) < .02); }
// でたらめ操作で壁・障害物をすり抜けない、値が壊れない
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 * 2 - 1; let worst = 0, hits = 0;
for (let n = 0; n < 12; n++) { const r = createRobot(c); r.place(-1.2, -1.2, 0);
  for (let i = 0; i < 25; i++) { const inp = { f: rnd() > 0 ? 1 : -1, l: rnd(), t: rnd() * .6, aim: rnd() * 3 };
    for (let k = 0; k < 25; k++) { r.advance(.02, inp, OBSTACLES); const s = r.state; assert.ok([s.x, s.y, s.h, s.vx, s.turret].every(Number.isFinite)); hits += s.hit;
      for (const p of r.body()) worst = Math.max(worst, Math.abs(p[0]) - FIELD / 2, Math.abs(p[1]) - FIELD / 2);
      for (const o of OBSTACLES) worst = Math.max(worst, overlap(r.body(), o)?.[2] ?? 0); } } }
console.log('最大めり込み[m]', worst, '接触コマ', hits); assert.ok(worst < .02 && hits > 50); 
console.log('OK');

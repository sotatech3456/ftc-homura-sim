// 球: 転がり、発射、HIVE。 node test-balls.mjs
import assert from 'node:assert/strict';
import { createRobot, DEFAULTS, OBSTACLES, FIELD } from './src/physics.js';
import { createBalls, gapTo, BALL, KINDS } from './src/balls.js';
import { createShooter, topSpin, ballSpeed, heightAt } from './src/shooter.js';
import { planShot, fire } from './src/shot.js';
let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; const c = { ...DEFAULTS };
// 空気抵抗なしに近い短い距離で放物線と合う
assert.ok(Math.abs(heightAt(.5, 5, Math.PI / 4).z - (.5 - 9.80665 * .25 / 25)) < .005);
{ // でたらめ運転+吸い込み+発射。すり抜け・消失・値の破損がない
  const r = createRobot(c), B = createBalls(rnd), sh = createShooter(); r.place(-1.2, -1.2, 0); B.reset(r.body()); assert.deepEqual(B.list.map(b => b.kind), KINDS); B.intake = true;
  let out = 0, into = 0, below = 0, most = 0, shots = 0, picked = 0;
  for (let i = 0; i < 90; i++) { const inp = { f: rnd() > .5 ? 1 : -1, l: rnd() * 2 - 1, t: rnd() - .5, aim: rnd() * 6 };
    for (let k = 0; k < 50; k++) { r.advance(.01, inp, OBSTACLES); const n = B.held.length; if (k === 25 && n) { sh.w = 300 + rnd() * 300; shots += fire(r.state, c, sh, B, .9 + rnd() * .4, rnd); }
      const m = B.held.length; B.step(.005, r); B.step(.005, r); picked += B.held.length - m; most = Math.max(most, B.held.length); assert.equal(B.held.length, B.list.filter(b => b.held).length);
      for (const b of B.list) { assert.ok(Number.isFinite(b.x + b.y + b.z + b.vx + b.vy + b.vz)); if (b.held || b.out) continue; below = Math.max(below, b.r - b.z);
        if (b.z < .2) { out = Math.max(out, Math.abs(b.x) + b.r - FIELD / 2, Math.abs(b.y) + b.r - FIELD / 2); if (!b.safe) into = Math.max(into, b.r - gapTo(r.body(), b.x, b.y).gap); } } } }
  console.log({ out, into, below, most, shots, picked, lost: B.lost }); assert.ok(out < .002 && into < .003 && below < 1e-6 && most <= BALL.max && shots > 5 && picked > 5); }
{ // 正面から止まって撃つ: 花粉3個とNECTAR3個で傾き、反対のCELLが上を向き、中身は落ちる
  const r = createRobot(c), B = createBalls(rnd), sh = createShooter(), h = B.hives.red; r.place(-.8, -1.35, 0); B.reset(r.body()); for (let i = 0; i < 400; i++) B.step(.005, r);
  assert.equal(B.inside('red').length, 3); assert.equal(B.inside('blue').length, 3); assert.ok(!h.moving && h.tips === 0); const up = h.up;
  for (let n = 0; n < 4 && !h.tips; n++) { const p = planShot(r.state, c, h, h.up); assert.ok(p.ok); r.state.turret = p.angle; sh.w = p.spin; assert.ok(fire(r.state, c, sh, B, p.el, rnd)); for (let i = 0; i < 700; i++) B.step(.005, r); }
  console.log('傾き', h.tips, '残り', B.held.length, '青', B.inside('blue').length); assert.equal(h.tips, 1); assert.equal(h.up, -up); assert.equal(B.inside('blue').length, 3);
  for (let i = 0; i < 1200; i++) B.step(.005, r); assert.equal(B.inside('red').length, 0); assert.ok(B.list.filter(b => b.kind === 'red').every(b => b.z < .2)); }
{ // 走りながら撃っても入る
  let ok = 0; for (let n = 0; n < 8; n++) { const r = createRobot(c), B = createBalls(rnd), sh = createShooter(); r.place(-.9, -1.4, 0); B.reset(r.body()); B.list.splice(0, 24); r.state.vx = 1; const p = planShot(r.state, c, B.hives.red, B.hives.red.up), b = B.held[0]; r.state.turret = p.angle; sh.w = p.spin; fire(r.state, c, sh, B, p.el, rnd); for (let i = 0; i < 500; i++) B.step(.005, r); ok += B.inside('red').includes(b); } console.log('走りながら', ok, '/ 8'); assert.ok(ok >= 6); }
{ const sh = createShooter(); sh.goal = ballSpeed(1, c) ** -1 * 5.3; let t = 0; while (sh.w < .985 * sh.goal && t < 20) { sh.step(.01, 12.3); t += .01; } console.log('5.3 m/sまで', t.toFixed(2), '秒', (sh.w * 9.549).toFixed(0), 'rpm 最大', ballSpeed(topSpin(12.3), c).toFixed(2)); assert.ok(t < 10); const w = sh.w; sh.fired(5.3); assert.ok(sh.w < w && sh.w > .98 * w); }
console.log('OK');

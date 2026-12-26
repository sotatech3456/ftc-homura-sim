// 球(黄=POLLEN、赤青=NECTAR)。転がる・飛ぶ・HIVEに入る。質量は機体より十分軽いとして扱う。
import { FIELD, OBSTACLES, CAD, G } from './physics.js';
import { createHive, HOLE, REAR, MOUTH, PIVOT } from './hive.js';
import { POLLEN, NECTAR, dragOf, SHOOT_ASSUMED } from './shooter.js';
export const BALL = { floor: 24, preload: 4, nectar: 3, max: 4, roll: .25, bounce: .45, hop: .4, soft: .3, rub: .24 };   // roll=転がりの減速[m/s²]。はね返りと摩擦は仮定
export const KINDS = [...Array(BALL.floor + BALL.preload).fill('pollen'), ...Array(BALL.nectar).fill('red'), ...Array(BALL.nectar).fill('blue')];
const half = FIELD / 2, WALL = .296, BODY = .30, MOUTH_HALF = .15;
export const SLOTS = [[-.053, 0, .255], [-.053, 0, .175], [.03, 0, .12], [.11, 0, .075]];   // 機体の中での見た目の位置(仮)
const RODS = [[[-.31, 0, 1.053], [.31, 0, 1.053]], ...[-1, 1].flatMap(x => [-1, 1].map(y => [[x * .322, y * .012, 1.045], [x * .592, y * .468, .012]]))];
// 円の中心から見た凸多角形: 押し出す向きnと、すき間(負なら重なり)
export function gapTo(poly, x, y) {
  let inside = true, area = 0, near = Infinity, nx = 0, ny = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; area += p[0] * q[1] - q[0] * p[1]; }
  const w = Math.sign(area);
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey);
    if (w * (ex * (y - p[1]) - ey * (x - p[0])) < 0) inside = false;
    const t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (y - p[1]) * ey) / l / l)), ax = p[0] + t * ex, ay = p[1] + t * ey, d = Math.hypot(x - ax, y - ay);
    if (d < near) { near = d; cx = ax; cy = ay; const s = d > 1e-9; nx = s ? (x - ax) / d : w * ey / l; ny = s ? (y - ay) / d : -w * ex / l; }
  }
  return inside ? { nx: -nx, ny: -ny, gap: -near, cx, cy } : { nx, ny, gap: near, cx, cy };
}
export function createBalls(random = Math.random) {
  const list = [], hives = { red: createHive('red'), blue: createHive('blue') };
  const B = { list, hives, reset, step, shoot, intake: false, held: [], lost: 0 };
  const inCell = (b, h, end) => { const [a, v, q] = h.local(end, b.x, b.y, b.z); return q > REAR && q < MOUTH - b.r && gapTo(HOLE, a, v).gap < 0; };
  B.inside = side => list.filter(b => !b.held && b.z > .6 && inCell(b, hives[side], hives[side].up));
  B.load = side => B.inside(side).reduce((t, b) => t + b.m / POLLEN.m, 0);
  const make = (kind, x, y, z, o = {}) => ({ kind, ...(kind === 'pollen' ? POLLEN : NECTAR), x, y, z, vx: 0, vy: 0, vz: 0, held: false, out: 0, safe: 0, load: 0, ...o });
  function reset(robotBody) {
    list.length = 0; B.lost = 0; hives.red.reset(); hives.blue.reset();
    const r = POLLEN.r, lim = half - r, room = r + .01;
    for (let tries = 0; list.length < BALL.floor && tries < 9000; tries++) {
      const x = (random() * 2 - 1) * lim, y = (random() * 2 - 1) * lim;
      if ([...OBSTACLES, robotBody].some(o => gapTo(o, x, y).gap < room) || list.some(b => Math.hypot(b.x - x, b.y - y) < 2 * room)) continue;
      const a = random() * 2 * Math.PI, v = .3 + random() * .7; list.push(make('pollen', x, y, r, { vx: v * Math.cos(a), vy: v * Math.sin(a) }));
    }
    B.held = []; for (let i = 0; i < BALL.preload; i++) { const b = make('pollen', 0, 0, .1, { held: true }); list.push(b); B.held.push(b); }
    for (const side of ['red', 'blue']) for (const a of [-.11, 0, .11]) list.push(make(side, ...hives[side].point(hives[side].up, a, .009, .31)));
  }
  // 面に当たった時: nは球を押し出す向き、uは面の速さ
  function hit(b, nx, ny, nz, depth, bounce, ux = 0, uy = 0, uz = 0) {
    b.x += nx * depth; b.y += ny * depth; b.z += nz * depth;
    const rx = b.vx - ux, ry = b.vy - uy, rz = b.vz - uz, v = rx * nx + ry * ny + rz * nz; if (v >= 0) return;
    const j = -(1 + (v < -.25 ? bounce : 0)) * v, tx = rx - v * nx, ty = ry - v * ny, tz = rz - v * nz, t = Math.hypot(tx, ty, tz), k = v < -.25 && t ? Math.min(BALL.rub * j, .4 * t) / t : 0;
    b.vx += j * nx - k * tx; b.vy += j * ny - k * ty; b.vz += j * nz - k * tz;
  }
  const flat = (b, nx, ny, depth, ux, uy) => { b.x += nx * depth; b.y += ny * depth; const v = (b.vx - ux) * nx + (b.vy - uy) * ny; if (v < 0) { const k = -(1 + (v < -.1 ? BALL.bounce : 0)) * v; b.vx += k * nx; b.vy += k * ny; } };
  // 高さhの柱。上に乗った球は外へ落とす
  function prism(b, poly, h, ux = 0, uy = 0) {
    if (b.z - b.r >= h) return; const g = gapTo(poly, b.x, b.y); if (g.gap >= b.r) return;
    if (b.z < h) return flat(b, g.nx, g.ny, b.r - g.gap, ux, uy);
    const e = Math.max(0, g.gap), d = Math.hypot(e, b.z - h); if (d >= b.r) return;
    if (d < 1e-9 || !e) { hit(b, 0, 0, 1, b.r - d, BALL.soft, ux, uy); if (Math.hypot(b.vx - ux, b.vy - uy) < .4) { b.vx = ux + g.nx * .4; b.vy = uy + g.ny * .4; } } else hit(b, g.nx * e / d, g.ny * e / d, (b.z - h) / d, b.r - d, BALL.soft, ux, uy);
  }
  function near(b, px, py, pz, r = 0, w = 0) { const dx = b.x - px, dy = b.y - py, dz = b.z - pz, d = Math.hypot(dx, dy, dz); if (d < b.r + r && d > 1e-9) hit(b, dx / d, dy / d, dz / d, b.r + r - d, BALL.soft, 0, -w * (pz - PIVOT), w * py); }
  function hiveHit(b) {
    if (Math.abs(b.x) > .75 || Math.abs(b.y) > .8) return;
    for (const [p, q] of RODS) { const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], t = Math.max(0, Math.min(1, ((b.x - p[0]) * dx + (b.y - p[1]) * dy + (b.z - p[2]) * dz) / (dx * dx + dy * dy + dz * dz))); near(b, p[0] + t * dx, p[1] + t * dy, p[2] + t * dz, .013); }
    if (b.z < .6) return;
    for (const s of [-1, 1]) { const n = Math.sin(s * .42), c = Math.cos(s * .42), y = b.y - s * .073, z = b.z - .94, h = Math.max(-.0825, Math.min(.0825, -n * y + c * z)); near(b, Math.max(-.3825, Math.min(.3825, b.x)), s * .073 - n * h, .94 + c * h); }
    for (const h of [hives.red, hives.blue]) for (const end of [-1, 1]) {
      const [a, v, q] = h.local(end, b.x, b.y, b.z); if (q < REAR - b.r || q > MOUTH + b.r || Math.abs(a) > .32 || v < -.1 || v > .38) continue;
      const g = gapTo(HOLE, a, v), at = (x, y, z) => { const p = h.point(end, x, y, z); near(b, p[0], p[1], p[2], 0, h.rate); };
      if (g.gap < 0 && q < REAR + b.r) at(a, v, REAR);
      if (Math.abs(g.gap) < b.r) at(g.cx, g.cy, Math.max(REAR, Math.min(MOUTH, q)));
    }
  }
  const grounded = b => b.z <= b.r + 1e-6 && b.vz === 0;
  function fly(b, dt) {
    const n = Math.ceil(dt / .001), h = dt / n, k = dragOf(b);
    for (let i = 0; i < n; i++) {
      const s = k * Math.hypot(b.vx, b.vy, b.vz) * h; b.vx -= s * b.vx; b.vy -= s * b.vy; b.vz -= s * b.vz + G * h;
      b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; hiveHit(b);
      if (b.z < b.r) { const v = b.vz; hit(b, 0, 0, 1, b.r - b.z, BALL.hop); if (v > -.4) b.vz = 0; }
    }
  }
  function walls(b) {
    const lim = half - b.r;
    if (b.z < WALL) { if (Math.abs(b.x) > lim) flat(b, -Math.sign(b.x), 0, Math.abs(b.x) - lim, 0, 0); if (Math.abs(b.y) > lim) flat(b, 0, -Math.sign(b.y), Math.abs(b.y) - lim, 0, 0); }
    else if (Math.max(Math.abs(b.x), Math.abs(b.y)) > half + .03) { b.out = 3; B.lost++; return; }
    if (grounded(b)) for (const o of OBSTACLES) { const g = gapTo(o, b.x, b.y); if (g.gap < b.r) flat(b, g.nx, g.ny, b.r - g.gap, 0, 0); }
    else if (b.z < .65) OBSTACLES.forEach((o, i) => { if (i < 4) prism(b, o, .544); else if ((i - 4) % 3 === 0) prism(b, o, .05); });
  }
  function step(dt, robot) {
    const s = robot.state, body = robot.body(), c = Math.cos(s.h), n = Math.sin(s.h);
    for (const side of ['red', 'blue']) hives[side].step(dt, B.load(side));
    B.held.forEach((b, i) => { b.load = Math.max(0, b.load - dt); const [x, y, z] = SLOTS[i], k = b.load / SHOOT_ASSUMED.intakeTime, px = x + (CAD.front - x) * k; b.x = s.x + c * px - n * y; b.y = s.y + n * px + c * y; b.z = z + (b.r - z) * k; b.vx = s.vx; b.vy = s.vy; b.vz = 0; });
    for (const b of list) if (b.out && (b.out = Math.max(0, b.out - dt)) === 0) { const q = half - .15; Object.assign(b, { x: Math.max(-q, Math.min(q, b.x)), y: Math.max(-q, Math.min(q, b.y)), z: .15, vx: 0, vy: 0, vz: 0 }); }   // 外へ出た球は近くへ戻す(マニュアル10.8.2)
    const live = list.filter(b => !b.held && !b.out);
    for (const b of live) {
      b.safe = Math.max(0, b.safe - dt);
      if (!grounded(b)) { fly(b, dt); continue; }
      const v = Math.hypot(b.vx, b.vy), k = v ? Math.max(0, 1 - BALL.roll * dt / v) : 0; b.vx *= k; b.vy *= k; b.x += b.vx * dt; b.y += b.vy * dt;
    }
    if (B.intake) for (const b of live) {       // 前の口に触れた黄色い球を取り込む
      if (B.held.length >= BALL.max || b.kind !== 'pollen' || b.z > .07) continue;
      const dx = b.x - s.x, dy = b.y - s.y, f = c * dx + n * dy, l = c * dy - n * dx;
      if (f > CAD.front - .02 && f < CAD.front + b.r + .015 && Math.abs(l) < MOUTH_HALF) { b.held = true; b.load = SHOOT_ASSUMED.intakeTime; B.held.push(b); }
    }
    const free = live.filter(b => !b.held);
    for (let pass = 0; pass < 4; pass++) {
      for (const b of free) if (!b.safe && b.z - b.r < BODY) { const vx = s.vx - s.yaw * (b.y - s.y), vy = s.vy + s.yaw * (b.x - s.x); prism(b, body, BODY, vx, vy); }
      for (let i = 0; i < free.length; i++) for (let j = 0; j < i; j++) {
        const a = free[i], b = free[j], dx = a.x - b.x, dy = a.y - b.y, sum = a.r + b.r; if (Math.abs(dx) > sum || Math.abs(dy) > sum) continue;
        const floor = grounded(a) && grounded(b), dz = floor ? 0 : a.z - b.z, reach = floor ? 2 * Math.sqrt(a.r * b.r) : sum, d = Math.hypot(dx, dy, dz); if (d >= reach || !d) continue;
        const nx = dx / d, ny = dy / d, nz = dz / d, e = (reach - d) / 2, v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (a.vz - b.vz) * nz;
        a.x += nx * e; a.y += ny * e; a.z += nz * e; b.x -= nx * e; b.y -= ny * e; b.z -= nz * e;
        if (v < 0) { const k = -(1 + (v < -.1 ? BALL.bounce : 0)) * v / 2; a.vx += k * nx; a.vy += k * ny; a.vz += k * nz; b.vx -= k * nx; b.vy -= k * ny; b.vz -= k * nz; }
      }
      for (const b of free) { if (b.z < b.r) { b.z = b.r; if (b.vz < 0) b.vz = 0; } if (!b.out) walls(b); }
    }
    for (const b of free) if (!b.safe && !b.out && b.z < BODY) { const g = gapTo(robot.body(), b.x, b.y), e = b.r - g.gap; if (e > 5e-4) robot.push(-g.nx, -g.ny, e, g.cx, g.cy); }   // 壁との間にはさまった球が機体を止める
  }
  function shoot(p, v) { const b = B.held[0]; if (!b || b.load) return false; B.held.shift(); Object.assign(b, { held: false, safe: .25, x: p[0], y: p[1], z: p[2], vx: v[0], vy: v[1], vz: v[2] }); return true; }
  return B;
}

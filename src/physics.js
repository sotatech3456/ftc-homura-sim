// Homuraの部品スペックから機体の動きを計算する。単位は m, kg, s, N, A, V, rad。
// 機体座標: x=前, y=左, z=上。角度は左回りが正。
export const G = 9.80665, RPM = 2 * Math.PI / 60, KGCM = 0.0980665, DT = 5e-4;
export const FIELD = 3.6575;

// ---- 部品 (公式ページの値) ----
export const MOTOR = { name: 'goBILDA 5203-2402-0005', stall: 7.9 * KGCM, stallA: 9.2, freeA: 0.25, free: 1150 * RPM, mass: 0.399 };
export const SERVOS = {
  balanced: { name: 'Smart Robot Servo V2 Balanced', sku: 'REV-41-3334', v6: [0.14, 13.5, 2.1], v74: [0.12, 16.7, 2.6] },
  ultra: { name: 'Smart Robot Servo V2 UltraSpeed', sku: 'REV-41-3336', v6: [0.043, 5.6, 2.9], v74: [0.035, 6.2, 3.7] },
};
// ---- CADで測った値 ----
export const CAD = {
  halfBase: 0.130, halfTrack: 0.156, wheelR: 0.052,
  drive: [16, 42], gear: [15, 20], ring: [16, 100],
  turretX: -0.053, front: 0.265, back: -0.191, side: 0.198, height: 0.398,
};
export const DEFAULTS = {
  servo: 'balanced', servoCount: 2, servoVolts: 5, turretLimit: 180, driveOut: 42, pinion: 15,
  mass: 15, grip: 0.6, battery: 12.5, hood: 0, shotEff: 0.77,
};
// 実機で測っていない値。画面にも「仮定」と出す。
export const ASSUMED = {
  beltEff: 0.95, turretEff: 0.85, rollerDrag: 0.05, creep: 0.04, wheelInertia: 1.6e-3,
  batteryR: 0.08, idleA: 1.5, turretInertia: 0.0205, turretFriction: 0.15, servoRise: 0.04, wallFriction: 0.3,
};
export const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function servoAt(id, volts) {
  const s = SERVOS[id], w = t => Math.PI / 3 / t, a = s.v6, b = s.v74;
  if (volts <= 6) return { free: w(a[0]) * volts / 6, stall: a[1] * KGCM * volts / 6, stallA: a[2] * volts / 6 };
  const k = (volts - 6) / 1.4, mix = (p, q) => p + (q - p) * k;
  return { free: mix(w(a[0]), w(b[0])), stall: mix(a[1], b[1]) * KGCM, stallA: mix(a[2], b[2]) };
}
export function derive(cfg) {
  const driveRatio = cfg.driveOut / CAD.drive[0];
  const turretRatio = CAD.gear[1] / cfg.pinion * CAD.ring[1] / CAD.ring[0];
  const servo = servoAt(cfg.servo, cfg.servoVolts);
  const L = CAD.front - CAD.back, W = 2 * CAD.side;
  return {
    driveRatio, turretRatio, servo,
    wheelFree: MOTOR.free / driveRatio,
    speedFree: MOTOR.free / driveRatio * CAD.wheelR,
    spinFree: MOTOR.free / driveRatio * CAD.wheelR / (CAD.halfBase + CAD.halfTrack),
    motorForce: MOTOR.stall * driveRatio * ASSUMED.beltEff / CAD.wheelR * 4,
    gripForce: cfg.mass * G * cfg.grip * Math.SQRT1_2,
    turretFree: servo.free / turretRatio,
    turretTorque: servo.stall * cfg.servoCount * turretRatio * ASSUMED.turretEff,
    yawInertia: cfg.mass * (L * L + W * W) / 12,
  };
}

export function createRobot(cfg) {
  let d = derive(cfg);
  const R = MOTOR, ohm = 12 / R.stallA, ke = (12 - R.freeA * ohm) / R.free, kt = R.stall / (R.stallA - R.freeA);
  const wheels = [[1, 1, -1], [1, -1, 1], [-1, 1, 1], [-1, -1, -1]].map(([fx, ly, k]) =>
    ({ x: fx * CAD.halfBase, y: ly * CAD.halfTrack, ly, k, w: 0, angle: 0, duty: 0, amps: 0, slip: 0 }));
  const s = {
    x: 0, y: 0, h: 0, vx: 0, vy: 0, yaw: 0, wheels, volts: cfg.battery, amps: 0,
    turret: 0, turretRate: 0, turretCmd: 0, turretAmps: 0, hit: false, saturated: false,
  };
  const lever = CAD.halfBase + CAD.halfTrack;

  function driveControl(f, l, t) {            // 各 -1..1 (前, 左, 左旋回)
    const raw = wheels.map(w => f + w.k * l - w.ly * t), top = Math.max(1, ...raw.map(Math.abs));
    wheels.forEach((w, i) => { const goal = raw[i] / top; w.duty = clamp(goal + 0.8 * (goal - w.w / d.wheelFree), -1, 1); });
  }
  function driveStep() {
    const c = Math.cos(s.h), n = Math.sin(s.h), px = c * s.vx + n * s.vy, py = c * s.vy - n * s.vx;
    const N = cfg.mass * G / 4; let fx = 0, fy = 0, tz = 0, amps = 0;
    for (const w of wheels) {
      const qx = px - s.yaw * w.y, qy = py + s.yaw * w.x, h = Math.SQRT1_2, uy = w.k * h;
      const slip = (w.w * CAD.wheelR - qx) * h - qy * uy;            // ローラー軸方向の滑り
      const roll = (qx - w.w * CAD.wheelR) * -uy + qy * h;
      const F = cfg.grip * N * slip / Math.hypot(slip, ASSUMED.creep);
      const D = -ASSUMED.rollerDrag * N * roll / Math.hypot(roll, ASSUMED.creep);
      const gx = F * h - D * uy, gy = F * uy + D * h;
      fx += gx; fy += gy; tz += w.x * gy - w.y * gx; w.slip = slip;
      const m = w.w * d.driveRatio;
      w.amps = (w.duty * s.volts - ke * m) / ohm;
      const drag = R.freeA * m / Math.hypot(m, 3);
      let T = kt * (w.amps - drag) * d.driveRatio;
      T *= T * w.w > 0 ? ASSUMED.beltEff : 1 / ASSUMED.beltEff;
      w.w += (T - gx * CAD.wheelR) / ASSUMED.wheelInertia * DT; w.angle += w.w * DT;
      amps += Math.max(0, w.duty * w.amps);
    }
    s.vx += (c * fx - n * fy) / cfg.mass * DT; s.vy += (n * fx + c * fy) / cfg.mass * DT;
    const acc = tz / d.yawInertia; s.yaw += acc * DT;
    s.amps = amps + ASSUMED.idleA + (s.extraA || 0); s.volts = Math.max(6, cfg.battery - ASSUMED.batteryR * s.amps);
    return acc;
  }
  function turretStep(rate, chassisAcc) {     // rate = 旋回の目標速度 [rad/s] (車体から見て)
    const sv = d.servo, reflected = cfg.servoCount * ASSUMED.servoRise * sv.stall / sv.free * d.turretRatio ** 2;
    const goal = clamp(rate, -d.turretFree, d.turretFree);
    const u = clamp(goal / d.turretFree + 6 * (goal - s.turretRate) / d.turretFree, -1, 1);
    const drive = d.turretTorque * (u - s.turretRate / d.turretFree);
    const J = ASSUMED.turretInertia, free = s.turretRate + (drive - J * chassisAcc) / (J + reflected) * DT;
    const fr = ASSUMED.turretFriction / (J + reflected) * DT;
    s.turretRate = Math.abs(free) <= fr ? 0 : free - Math.sign(free) * fr;
    s.turret += s.turretRate * DT; s.turretCmd = u;
    s.turretAmps = Math.abs(u - s.turretRate / d.turretFree) * sv.stallA * cfg.servoCount;
    if (cfg.turretLimit) {
      const lim = cfg.turretLimit * Math.PI / 180;
      if (Math.abs(s.turret) > lim) { s.turret = Math.sign(s.turret) * lim; s.turretRate = 0; }
    }
  }
  function advance(seconds, input, obstacles = null) {
    s.hit = false;
    for (let i = Math.round(seconds / DT), k = 0; i > 0; i--, k++) {
      if (k % 20 === 0) {
        driveControl(input.f, input.l, input.t);
        if (input.aim !== undefined) {        // 狙う向き(場の座標)。車体の回転を打ち消す分も足す
          let e = wrap(input.aim - s.h - s.turret);
          if (cfg.turretLimit) {              // 端を越えない回り方を選ぶ
            const lim = cfg.turretLimit * Math.PI / 180, goal = wrap(input.aim - s.h);
            const g = [goal, goal - 2 * Math.PI, goal + 2 * Math.PI].filter(v => Math.abs(v) <= lim).sort((a, b) => Math.abs(a - s.turret) - Math.abs(b - s.turret))[0];
            e = (g ?? clamp(goal, -lim, lim)) - s.turret;
          }
          s.want = 9 * e - s.yaw; s.saturated = Math.abs(s.want) > d.turretFree;
        } else { s.want = (input.turret || 0) * d.turretFree; s.saturated = false; }
      }
      turretStep(s.want, driveStep());
      s.x += s.vx * DT; s.y += s.vy * DT; s.h += s.yaw * DT;
      if (obstacles && k % 4 === 0) collide(obstacles);
    }
    return s;
  }
  function body() {
    const c = Math.cos(s.h), n = Math.sin(s.h), { front: f, back: b, side: w } = CAD;
    return [[f, w], [b, w], [b, -w], [f, -w]].map(([x, y]) => [s.x + c * x - n * y, s.y + n * x + c * y]);
  }
  function push(nx, ny, depth, px, py) {
    s.x += nx * depth; s.y += ny * depth; s.hit = true;
    const rx = px - s.x, ry = py - s.y, vx = s.vx - s.yaw * ry, vy = s.vy + s.yaw * rx, vn = vx * nx + vy * ny;
    if (vn >= 0) return;
    const rn = rx * ny - ry * nx, j = -vn / (1 / cfg.mass + rn * rn / d.yawInertia);
    const tx = -ny, ty = nx, vt = vx * tx + vy * ty, rt = rx * ty - ry * tx;
    const jt = clamp(-vt / (1 / cfg.mass + rt * rt / d.yawInertia), -ASSUMED.wallFriction * j, ASSUMED.wallFriction * j);
    s.vx += (nx * j + tx * jt) / cfg.mass; s.vy += (ny * j + ty * jt) / cfg.mass; s.yaw += (rn * j + rt * jt) / d.yawInertia;
  }
  function collide(obstacles) {
    const half = FIELD / 2;
    for (const [nx, ny] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const deep = body().map(p => ({ p, e: -(half + p[0] * nx + p[1] * ny) })).filter(q => q.e > 0);
      if (!deep.length) continue;
      const e = Math.max(...deep.map(q => q.e)), k = deep.length;
      push(nx, ny, e, deep.reduce((a, q) => a + q.p[0], 0) / k, deep.reduce((a, q) => a + q.p[1], 0) / k);
    }
    for (const o of obstacles) {
      const b = body(), hit = overlap(b, o); if (hit) push(...hit);
    }
  }
  return { state: s, advance, body, push, get derived() { return d; }, refresh() { d = derive(cfg); },
    place(x, y, h) { Object.assign(s, { x, y, h, vx: 0, vy: 0, yaw: 0, turret: 0, turretRate: 0, want: 0 }); for (const w of wheels) w.w = 0; } };
}
// 凸多角形どうし。aを押し出す向きと深さ、接点を返す
export function overlap(a, b) {
  let best = Infinity, nx = 0, ny = 0;
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const ax = (q[1] - p[1]) / l, ay = (p[0] - q[0]) / l, r = v => v[0] * ax + v[1] * ay;
    const A = a.map(r), B = b.map(r), lo = Math.max(...A) - Math.min(...B), hi = Math.max(...B) - Math.min(...A);
    if (lo <= 0 || hi <= 0) return null;
    if (hi < best) { best = hi; nx = ax; ny = ay; }
    if (lo < best) { best = lo; nx = -ax; ny = -ay; }
  }
  const inside = (v, poly) => { let s = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], c = Math.sign((q[0] - p[0]) * (v[1] - p[1]) - (q[1] - p[1]) * (v[0] - p[0])); if (s && c && c !== s) return false; s = c || s; } return true; };
  const pts = [...a.filter(v => inside(v, b)), ...b.filter(v => inside(v, a))], use = pts.length ? pts : b, k = use.length;
  return [nx, ny, best, use.reduce((t, v) => t + v[0], 0) / k, use.reduce((t, v) => t + v[1], 0) / k];
}
const circle = (x, y, r) => Array.from({ length: 12 }, (_, i) => [x + r * Math.cos(i * Math.PI / 6), y + r * Math.sin(i * Math.PI / 6)]);
export const FLOWERS = [[0.5942, -1.7282], [1.7282, 0.5942], [-1.7282, -0.5942], [-0.5942, 1.7282]];
export const OBSTACLES = [
  ...FLOWERS.map(([x, y]) => circle(x, y, 0.063)),
  ...[-1, 1].flatMap(sx => [
    [[sx * 0.578, -0.495], [sx * 0.628, -0.495], [sx * 0.628, 0.495], [sx * 0.578, 0.495]],
    ...[-1, 1].map(sy => [[sx * 0.470, sy * 0.290], [sx * 0.496, sy * 0.275], [sx * 0.606, sy * 0.450], [sx * 0.580, sy * 0.465]]),
  ]),
];
// 広い場所で走らせて測る(表の「計算結果」)
export function bench(cfg) {
  const run = (input, value, secs = 4) => {
    const r = createRobot({ ...cfg, turretLimit: 0 }), log = []; for (let t = 0; t < secs; t += 0.01) { r.advance(0.01, input); log.push(value(r.state)); }
    const top = log.at(-1), i = log.findIndex(v => v >= top * 0.95); return { top, rise: (i + 1) * 0.01 };
  };
  const speed = s => Math.hypot(s.vx, s.vy), still = { f: 0, l: 0, t: 0 };
  const swing = deg => { const r = createRobot({ ...cfg, turretLimit: 0 }), a = deg * Math.PI / 180; let t = 0, ok = 0;
    while (t < 15 && ok < 5) { r.advance(0.01, { ...still, aim: a }); t += 0.01; ok = Math.abs(wrap(a - r.state.h - r.state.turret)) < 0.0175 ? ok + 1 : 0; } return t - 0.04; };
  return { forward: run({ ...still, f: 1 }, speed), strafe: run({ ...still, l: 1 }, speed), spin: run({ ...still, t: 1 }, s => s.yaw),
    turret: run({ ...still, turret: 1 }, s => s.turretRate), t90: swing(90), t180: swing(179.9) };
}

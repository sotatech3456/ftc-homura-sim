// シューター: 5000番モーター2個 → 同じ回転でホイール → 2倍の回転で鉄の円板。球はホイールと動かないフードの間を転がる。
import { G, RPM, KGCM } from './physics.js';
export const SHOOT_MOTOR = { name: 'goBILDA 5000-0002-4008', stall: 1.47 * KGCM, stallA: 9.2, freeA: .25, free: 6000 * RPM };
// CADで測った値
export const SHOOT_CAD = { wheelR: .0254, wheelX: .066, wheelZ: .313, orbit: .0609, disc: { r: .042, hole: .007, h: .008 }, discRatio: 2 };
// 撃ち上げ角[°]と球の速さの比(5500rpmで5.6m/s)は元のゲームの値。CADのライナーの先端だと約30°になる
export const HOOD = [51, 55, 59, 63, 67, 71, 75, 77], HOOD_CAD = 30, HOOD_SPEED = 60;
export const SHOOT_ASSUMED = { drag: .003, loss: 2, feed: .25, intakeTime: .35, spreadV: .01, spreadA: .4 * Math.PI / 180, cd: .47, air: 1.2 };
const D = SHOOT_CAD.disc, discMass = Math.PI * (D.r ** 2 - D.hole ** 2) * D.h * 7850;
export const SPIN_J = .5 * discMass * (D.r ** 2 + D.hole ** 2) * SHOOT_CAD.discRatio ** 2 + 3.8e-5 + 1e-5;
export const POLLEN = { r: .0355, m: .0249 }, NECTAR = { r: .0455, m: .0413 };
export const dragOf = b => .5 * SHOOT_ASSUMED.air * SHOOT_ASSUMED.cd * Math.PI * b.r ** 2 / b.m;
export const ballSpeed = (w, cfg) => .5 * w * SHOOT_CAD.wheelR * cfg.shotEff;
export const topSpin = volts => SHOOT_MOTOR.free * volts / 12 * .97;
export const muzzle = el => ({ x: SHOOT_CAD.wheelX - SHOOT_CAD.orbit * Math.sin(el), z: SHOOT_CAD.wheelZ + SHOOT_CAD.orbit * Math.cos(el) });
export function createShooter() {
  const m = SHOOT_MOTOR, ohm = 12 / m.stallA, ke = (12 - m.freeA * ohm) / m.free, kt = m.stall / (m.stallA - m.freeA);
  const s = { w: 0, goal: 0, amps: 0,
    step(dt, volts) {
      s.amps = 0; const n = Math.round(dt / .001);
      for (let i = 0; i < n; i++) {
        const need = (ke * s.goal + ohm * (m.freeA + SHOOT_ASSUMED.drag / kt / 2)) / volts, u = s.goal ? Math.max(0, Math.min(1, need + .03 * (s.goal - s.w))) : 0;
        const a = Math.max(0, (u * volts - ke * s.w) / ohm); s.amps += 2 * u * a / n;
        s.w = Math.max(0, s.w + (2 * kt * (a - m.freeA * Math.min(1, s.w / 20)) - SHOOT_ASSUMED.drag * Math.min(1, s.w / 20)) / SPIN_J * dt / n);
      }
    },
    fired(v) { const e = .5 * POLLEN.m * v * v * (5 / 3) * SHOOT_ASSUMED.loss; s.w = Math.sqrt(Math.max(0, s.w ** 2 - 2 * e / SPIN_J)); } };
  return s;
}
// 角度el、速さvで撃った球が水平距離dに着いた時の高さと時間(空気抵抗あり)
export function heightAt(d, v, el) {
  const k = dragOf(POLLEN), h = .006; let x = 0, z = 0, a = v * Math.cos(el), b = v * Math.sin(el), t = 0;
  while (t < 2.5) { const s = Math.hypot(a, b), a1 = a * (1 - k * s * h), b1 = b - (G + k * s * b) * h, nx = x + (a + a1) / 2 * h, nz = z + (b + b1) / 2 * h;
    if (nx >= d) { const q = (d - x) / (nx - x); return { z: z + (nz - z) * q, t: t + q * h, falling: b1 < 0 }; } x = nx; z = nz; a = a1; b = b1; t += h; }
  return { z: -9, t };
}
export function solveShot(d, dz, el, top) {
  if (d < .05 || heightAt(d, top, el).z < dz) return null;
  let lo = 1, hi = top; for (let i = 0; i < 12; i++) { const v = (lo + hi) / 2; if (heightAt(d, v, el).z < dz) lo = v; else hi = v; }
  return { v: hi, ...heightAt(d, hi, el) };
}

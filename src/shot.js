// どこへ・どの速さで撃つか。機体が動いているぶんも打ち消す。
import { CAD } from './physics.js';
import { HOOD, muzzle, solveShot, ballSpeed, topSpin, SHOOT_CAD, SHOOT_ASSUMED } from './shooter.js';
export const AIM = [0, .11, .5];               // CELLの中の狙う点(左右, 高さ, 奥行き)
export function planShot(s, cfg, hive, end) {
  const t = hive.point(end, ...AIM), c = Math.cos(s.h), n = Math.sin(s.h);
  const rx = CAD.turretX * c, ry = CAD.turretX * n, x = s.x + rx, y = s.y + ry, vx = s.vx - s.yaw * ry, vy = s.vy + s.yaw * rx, top = ballSpeed(topSpin(s.volts), cfg);
  let gx = t[0], gy = t[1], hit = null, el;
  const pick = () => { let first = null; for (const q of cfg.hood ? [cfg.hood] : HOOD) { const e = q * Math.PI / 180, m = muzzle(e), r = solveShot(Math.hypot(gx - x, gy - y) - m.x, t[2] - m.z, e, top); if (r) { r.el = e; if (r.falling) return r; first ??= r; } } return first; };   // 落ちながら入る、いちばん低い角度
  for (let i = 0; i < 2; i++) { hit = pick(); if (!hit) { gx = t[0]; gy = t[1]; break; } gx = t[0] - vx * hit.t; gy = t[1] - vy * hit.t; }
  const dist = Math.hypot(t[0] - x, t[1] - y);
  el = hit?.el ?? (cfg.hood || HOOD[0]) * Math.PI / 180;
  return { el, angle: Math.atan2(gy - y, gx - x), v: hit?.v ?? top, ok: !!hit, dist, spin: (hit?.v ?? top) / (.5 * SHOOT_CAD.wheelR * cfg.shotEff), target: t };
}
export function fire(s, cfg, shooter, balls, hood, random = Math.random) {
  const g = () => (random() + random() + random() - 1.5) * 2, el = hood + g() * SHOOT_ASSUMED.spreadA, a = s.h + s.turret + g() * SHOOT_ASSUMED.spreadA, v = ballSpeed(shooter.w, cfg) * (1 + g() * SHOOT_ASSUMED.spreadV);
  const m = muzzle(el), rx = CAD.turretX * Math.cos(s.h) + m.x * Math.cos(a), ry = CAD.turretX * Math.sin(s.h) + m.x * Math.sin(a);
  if (!balls.shoot([s.x + rx, s.y + ry, m.z], [v * Math.cos(el) * Math.cos(a) + s.vx - s.yaw * ry, v * Math.cos(el) * Math.sin(a) + s.vy + s.yaw * rx, v * Math.sin(el)])) return false;
  shooter.fired(v); return true;
}

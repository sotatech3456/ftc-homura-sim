// AUTOの動き。積んだ球を撃ち、床の球を集めて反対側へ回って撃ち、最後にLOADING ZONEへ入る。
import { wrap } from './physics.js';
import { TIMES } from './match.js';
export const AUTOS = { all: ['集めて撃つ', '積んだ4個を撃ったあと、床の球を集めて反対側へ回って撃ちます。最後にLOADING ZONEへ戻ります。'], load: ['積んだ球だけ', '積んだ4個を撃ってから、LOADING ZONEへ戻ります。'], stay: ['動かない', 'AUTOの30秒は止まったままです。'] };
const LANE = -1.2, PARK = [-1.4, .95];
export function createAuto(kind, side) {
  const S = side === 'red' ? 1 : -1; let left = false;             // 赤の座標で考えて、青は半回転する
  return ({ s, balls, front, time }) => {
    const still = { f: 0, l: 0, t: 0, shoot: false }; if (kind === 'stay') return still;
    const x = s.x * S, y = s.y * S, h = wrap(s.h + (S < 0 ? Math.PI : 0)), n = balls.held.length, rest = TIMES.auto - time;
    const go = (tx, ty, face, shoot = false, most = .9) => {
      let ax = tx, ay = ty;                                         // HIVEの脚とFLOWERの間を通って反対側へ
      if (Math.abs(y - ty) > .5 && Math.min(y, ty) < .7 && Math.max(y, ty) > -.7) { if (Math.abs(x - LANE) > .12) { ax = LANE; ay = y; } else ax = LANE; }
      const dx = ax - x, dy = ay - y, d = Math.hypot(dx, dy), v = d < .03 ? 0 : Math.min(most, d * 2.2), wx = v * dx / (d || 1), wy = v * dy / (d || 1), c = Math.cos(h), k = Math.sin(h);
      return { f: c * wx + k * wy, l: c * wy - k * wx, t: Math.max(-.6, Math.min(.6, wrap(face - h) * 1.5)), shoot };
    };
    if (!left && n && rest > 8) { if (x < -1.45) return go(-1.4, y, 0, true, .4); return { ...still, shoot: true }; }   // まず壁から離れて4個
    left = true;
    if (kind === 'load' || rest < 9 || n >= 4 || (n >= 3 && rest < 14)) return go(...PARK, 0, front && n > 0);
    const ball = balls.list.filter(b => b.kind === 'pollen' && !b.held && !b.out && b.z < .07 && b.x * S < -.35 && b.x * S > -1.62 && Math.abs(b.y) < 1.62 && (Math.abs(b.y) > .75 || b.x * S < -.95))
      .map(b => [b.x * S, b.y * S]).sort((p, q) => Math.hypot(p[0] - x, p[1] - y) - Math.hypot(q[0] - x, q[1] - y))[0];
    if (!ball) return go(...PARK, 0, front && n > 0);
    const a = Math.atan2(ball[1] - y, ball[0] - x), off = Math.abs(wrap(a - h)); return go(...ball, a, false, off > .5 ? .12 : .8);
  };
}

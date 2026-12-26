// HIVE: 左右に傾く2つの筒(CELL)。球が入ると傾く。
export const PIVOT = 1.1163, TILT = Math.PI / 6, REAR = .25, MOUTH = .5447;
export const HOLE = [[-.2286, -.0378], [.2286, -.0378], [.254, -.0099], [.254, .1489], [.243, .172], [.0149, .3182], [-.0149, .3182], [-.243, .172], [-.254, .1489], [-.254, -.0099]];
export const HOLDS = 7.8, SWING = 1;          // 花粉何個ぶんまで傾かないか(元のゲームの推定値)、傾く時間[s](仮定)
export const centerX = side => side === 'red' ? -.3227 : .3227;
export function createHive(side) {
  const h = { side, angle: 0, rate: 0, from: 0, t: 0, moving: false, tips: 0, armed: 0,
    reset() { Object.assign(h, { angle: side === 'red' ? -TILT : TILT, rate: 0, moving: false, tips: 0, armed: 0 }); },
    get up() { return Math.sign(h.moving ? -h.from : h.angle); },            // 上を向いている(向く予定の)CELL
    local(end, x, y, z) { const c = Math.cos(h.angle), n = Math.sin(h.angle), k = z - PIVOT; return [x - centerX(side), -n * y + c * k, end * (c * y + n * k)]; },
    vector(end, a, v, q) { const c = Math.cos(h.angle), n = Math.sin(h.angle); return [a, -n * v + end * c * q, c * v + end * n * q]; },
    point(end, a, v, q) { const p = h.vector(end, a, v, q); return [p[0] + centerX(side), p[1], p[2] + PIVOT]; },
    step(dt, load) {
      if (h.moving) { h.t = Math.min(1, h.t + dt / SWING); const a = h.from * Math.cos(Math.PI * h.t); h.rate = (a - h.angle) / dt; h.angle = a; if (h.t === 1) { h.moving = false; h.rate = 0; h.tips++; } return; }
      h.armed = load > HOLDS ? h.armed + dt : 0;
      if (h.armed > .12) { h.moving = true; h.from = h.angle; h.t = 0; h.armed = 0; }
    } };
  h.reset(); return h;
}

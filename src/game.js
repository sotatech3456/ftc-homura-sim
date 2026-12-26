// 1回の運転・試合を進める。画面には触らないので、node だけで検査できる
import { createRobot, OBSTACLES, FIELD, CAD, wrap } from './physics.js';
import { createBalls } from './balls.js';
import { createShooter, HOOD, HOOD_SPEED, SHOOT_ASSUMED } from './shooter.js';
import { planShot, fire } from './shot.js';
import { phaseAt, zone, offWall, inZone, inGarden, total, LINES, TIMES, TOTAL } from './match.js';
import { createAuto } from './auto.js';
const deg = 180 / Math.PI;
export function createGame(cfg, random = Math.random) {
  const robot = createRobot(cfg), s = robot.state, balls = createBalls(random), shooter = createShooter(); let auto, wait, before, settled;
  const G = { robot, balls, shooter, side: 'red', mode: 'free', reset, step, cues: [], get hive() { return balls.hives[G.side]; }, get end() { return G.hive.up * (G.flip ? -1 : 1); },
    get angle() { return G.plan.angle + G.trim; }, get front() { return s.y * G.end > .85; }, get aimed() { return Math.abs(wrap(G.angle - s.h - s.turret)) < 2 / deg; },
    get ready() { return Math.abs(shooter.w - shooter.goal) < .012 * shooter.goal && Math.abs(G.hood - G.plan.el) < .01; }, get phase() { return G.mode === 'match' ? phaseAt(G.time) : G.mode === 'auto' ? { phase: 'AUTO', left: Math.max(0, TIMES.auto - G.time) } : { phase: 'FREE', left: G.time }; },
    counts() {
      const c = { ...G.facts }, live = !G.hive.moving;               // まだ終わっていない期間は、今終わったとして数える
      if (G.time < TIMES.auto || G.mode === 'auto') { c.leave = +offWall(robot.body()); c.autoPark = +inZone(robot.body(), zone('loading', G.side)); }
      const early = G.time < TIMES.auto + TIMES.transition; c.autoTips = early ? G.hive.tips : G.facts.autoTips; c.teleopTips = early ? 0 : G.hive.tips - G.facts.autoTips;
      c.cells = live ? balls.inside(G.side).length : 0; c.garden = balls.list.filter(b => inGarden(b, zone('garden', G.side))).length;
      if (G.time < TOTAL) c.teleopPark = early ? 0 : +inZone(robot.body(), zone('loading', G.side));
      for (const l of LINES) c[l.key] = G.mode === 'auto' && l.period !== 'AUTO' ? 0 : Math.min(l.most, c[l.key]); return c;
    },
    get score() { return G.mode === 'free' ? G.hive.tips * 20 + (G.hive.moving ? 0 : balls.inside(G.side).length * 2) : total(G.counts()); } };
  function reset(mode, side, kind) {
    const S = side === 'red' ? 1 : -1; Object.assign(G, { mode, side, flip: false, trim: 0, manual: null, time: 0, done: false, hood: HOOD[0] / deg, cues: [] });
    robot.refresh(); robot.place(mode === 'free' ? -1.2 * S : -(FIELD / 2 + CAD.back - .002) * S, -1.2 * S, S > 0 ? 0 : Math.PI); balls.reset(robot.body());
    shooter.w = 0; wait = 0; before = ''; settled = 0; balls.intake = true; auto = createAuto(kind, side); G.facts = Object.fromEntries(LINES.map(l => [l.key, 0]));
    G.plan = planShot(s, cfg, G.hive, G.end); G.hood = G.plan.el; G.stats = { dist: 0, top: 0, aimed: 0, hits: 0, touching: false, shots: 0 };
  }
  function shootStep(dt, want) {
    G.plan = planShot(s, cfg, G.hive, G.end); shooter.goal = balls.held.length || want ? G.plan.spin : 0; shooter.step(dt, s.volts); s.extraA = shooter.amps;
    const e = HOOD_SPEED / deg * dt; G.hood += Math.max(-e, Math.min(e, G.plan.el - G.hood)); wait = Math.max(0, wait - dt);
    if (want && !wait && balls.held.length && G.ready && (G.manual !== null || G.aimed) && fire(s, cfg, shooter, balls, G.hood, random)) { wait = SHOOT_ASSUMED.feed; G.stats.shots++; }
  }
  // user() は人の操作 { f, l, t, swing, shoot }。AUTOと移行の間は使わない
  function step(dt, user) {
    if (G.done) return; const { phase } = G.phase, stop = { f: 0, l: 0, t: 0, swing: 0, shoot: false };
    if (phase === 'AUTO' && before === '') G.cues.push('START');
    if (G.mode === 'match' && phase !== before) {
      if (before === 'AUTO') { G.facts.leave = +offWall(robot.body()); G.facts.autoPark = +inZone(robot.body(), zone('loading', G.side)); G.cues.push('AUTO_END'); }
      if (before === 'TRANSITION') { G.facts.autoTips = G.hive.tips; G.cues.push('TELEOP'); }
      if (before === 'TELEOP') { G.facts.teleopPark = +inZone(robot.body(), zone('loading', G.side)); G.cues.push('END'); }
    }
    before = phase; if (G.mode === 'auto' && G.time >= TIMES.auto) { G.cues.push('AUTO_END'); G.done = true; return; }
    if (phase === 'SETTLE') { settled += dt; if (settled > 8 || (settled > 1 && !G.hive.moving && balls.list.every(b => b.held || b.out || b.z < .15 || Math.hypot(b.vx, b.vy, b.vz) < .15))) { G.done = true; return; } }   // 飛んでいる球とHIVEが止まるまで待つ
    const u = phase === 'AUTO' ? auto({ s, balls, front: G.front && G.plan.ok, time: G.time }) : phase === 'FREE' || phase === 'TELEOP' ? user() : stop, cmd = { f: u.f, l: u.l, t: u.t };
    if (u.swing) { G.manual = 0; cmd.turret = u.swing; } else if (G.manual === null) cmd.aim = G.angle; else cmd.turret = 0;
    robot.advance(dt, cmd, OBSTACLES); G.time += dt; const q = G.stats, v = Math.hypot(s.vx, s.vy); q.dist += v * dt; q.top = Math.max(q.top, v); if (G.aimed) q.aimed += dt;
    shootStep(dt, u.shoot); const hit = s.hit; balls.step(dt / 2, robot); balls.step(dt / 2, robot); s.hit = hit; if (hit && !q.touching) q.hits++; q.touching = hit;
  }
  reset('free', 'red', 'all'); return G;
}

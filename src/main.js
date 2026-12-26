import { buildScene } from './scene.js';
import { createRobot, derive, bench, DEFAULTS, SERVOS, MOTOR, CAD, ASSUMED, OBSTACLES, FIELD, wrap, KGCM, G } from './physics.js';
import { createBalls, BALL, KINDS } from './balls.js';
import { createShooter, SHOOT_MOTOR, SHOOT_CAD, SHOOT_ASSUMED, HOOD, HOOD_CAD, HOOD_SPEED, SPIN_J, ballSpeed, topSpin } from './shooter.js';
import { HOLDS } from './hive.js';
import { planShot, fire } from './shot.js';
import { board, startRun, submit } from './rank.js';
const $ = id => document.getElementById(id), deg = 180 / Math.PI, f = (v, n = 1) => v.toFixed(n);
let saved = {}; try { saved = JSON.parse(localStorage.homura || '{}'); } catch {}
const opt = { mode: 'free', side: 'red', stand: 'mid', quality: 'high', ...saved.opt }, cfg = { ...DEFAULTS, ...saved.cfg };
const save = () => { try { localStorage.homura = JSON.stringify({ opt, cfg, name: saved.name }); } catch {} };
const world = buildScene($('view')), { THREE, renderer, scene, camera } = world, robot = createRobot(cfg), s = robot.state, balls = createBalls(), ballMeshes = KINDS.map(world.addBall), shooter = createShooter();
const views = ['driver', 'chase', 'turret', 'top'], names = { driver: '運転席', chase: '機体の後ろ', turret: 'タレット', top: '真上' };
let plan, hood = HOOD[0] / deg, wait = 0, view = 'driver', running = false, paused = false, time = 0, countdown = 0, trim = 0, manual = null, flip = false, stats, last = 0, carry = 0, showInfo = true, showTips = true;
const held = new Set(), S = () => opt.side === 'red' ? 1 : -1;

function reset() {
  robot.refresh(); robot.place(-1.2 * S(), -1.2 * S(), opt.side === 'red' ? 0 : Math.PI);
  balls.reset(robot.body());
  flip = false; shooter.w = 0; wait = 0; balls.intake = true; plan = planShot(s, cfg, hive(), aimEnd()); hood = plan.el;
  time = 0; trim = 0; manual = null; paused = false; carry = 0; stats = { dist: 0, top: 0, aimed: 0, hits: 0, touching: false, shots: 0, fair: standard() }; countdown = opt.mode === 'match' ? 3 : 0;
  look = null;
}
function restart() { reset(); run = opt.mode === 'match' && stats.fair ? startRun() : null; }
function begin() { document.activeElement?.blur(); restart(); resetView(); running = true; for (const i of ['menu', 'over', 'rank']) $(i).hidden = true; for (const i of ['clock', 'tools', 'hud']) $(i).hidden = false; $('tips').hidden = !showTips; $('info').hidden = !showInfo; $('mode').textContent = opt.mode === 'match' ? '試合' : '練習'; }
function toMenu() { running = false; held.clear(); for (const i of ['clock', 'tools', 'hud', 'info', 'over', 'tips']) $(i).hidden = true; $('menu').hidden = false; $('toast').textContent = ''; }
const dialog = () => ['menu', 'parts', 'help', 'over', 'rank'].some(i => !$(i).hidden);
const actions = {
  KeyV() { view = views[(views.indexOf(view) + 1) % views.length]; look = null; resetView(); flash(names[view]); }, KeyR() { resetView(); flash('視点を戻した', 700); }, KeyF() { showTips = !showTips; $('tips').hidden = !showTips; }, KeyC() { showInfo = !showInfo; $('info').hidden = !showInfo; },
  KeyH() { open('help'); }, KeyG() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()?.catch(() => flash('ここでは全画面にできません')); },
  Enter() { paused = !paused; $('toast').textContent = paused ? '一時停止' : ''; }, Backspace: restart, Delete: restart, Escape: toMenu,
  KeyO() { if (held.has('KeyP')) manual = null; else { flip = !flip; flash(flip ? '反対側を狙う' : '元の側を狙う', 700); } },
  KeyI() { balls.intake = !balls.intake; flash(balls.intake ? '吸い込み ON' : '吸い込み OFF', 700); },
  KeyU() { trim = 0; flash('ずらしを0に', 700); },
  ArrowLeft() { if (!held.has('KeyP')) trim += 1 / deg; }, ArrowRight() { if (!held.has('KeyP')) trim -= 1 / deg; },
};
let flashId; function flash(t, ms = 900) { $('toast').textContent = t; $('toast').style.fontSize = '30px'; clearTimeout(flashId); flashId = setTimeout(() => { $('toast').textContent = paused ? '一時停止' : ''; $('toast').style.fontSize = ''; }, ms); }
function open(id) { held.clear(); $(id).hidden = false; if (id === 'parts') renderParts(); }
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Escape' && ['parts', 'help', 'rank'].some(i => !$(i).hidden)) { for (const i of ['parts', 'help', 'rank']) $(i).hidden = true; return; }
  if (!running || dialog()) return; if (e.target.closest?.('button') && ['Enter', 'Space'].includes(e.code)) return;
  if (/^(Key|Arrow|Shift|Space|Enter|Back|Delete|Escape)/.test(e.code)) e.preventDefault();
  if (!e.repeat || e.code.startsWith('Arrow')) actions[e.code]?.(); held.add(e.code);
});
addEventListener('keyup', e => held.delete(e.code)); addEventListener('blur', () => held.clear());
let padBefore = [], padFire = false;
const getPad = () => { try { return [...(navigator.getGamepads?.() || [])].find(Boolean); } catch {} };   // 埋め込み表示では禁止されていて例外になることがある
function input() {
  const k = (a, b) => held.has(a) - held.has(b), pad = getPad(), dz = v => Math.abs(v) < .08 ? 0 : v;
  padFire = !!pad?.buttons[4]?.pressed;
  let up = k('KeyW', 'KeyS'), right = k('KeyD', 'KeyA'), turn = k('KeyQ', 'KeyE'), slow = held.has('ShiftLeft') || held.has('ShiftRight'), swing = held.has('KeyP') ? k('ArrowLeft', 'ArrowRight') : 0;
  if (pad) { const b = pad.buttons.map(q => q.pressed), hit = i => b[i] && !padBefore[i]; up += dz(-pad.axes[1]); right += dz(pad.axes[0]); turn += dz(-(pad.axes[2] || 0)); slow ||= b[6]; if (hit(5)) actions.KeyI();
    if (b[8]) { swing += b[14] - b[15]; if (hit(0)) manual = null; } else { if (hit(14)) actions.ArrowLeft(); if (hit(15)) actions.ArrowRight(); if (hit(0)) actions.KeyO(); } padBefore = b; }
  const m = Math.max(1, Math.hypot(up, right)), q = slow ? .35 : 1; up *= q / m; right *= q / m; turn = Math.max(-1, Math.min(1, turn)) * q;
  const wx = up * S(), wy = -right * S(), c = Math.cos(s.h), n = Math.sin(s.h), cmd = { f: c * wx + n * wy, l: c * wy - n * wx, t: turn };   // 運転席から見た向き → 機体の向き
  if (swing) { manual = 0; cmd.turret = swing; } else if (manual === null) cmd.aim = aimAngle(); else cmd.turret = 0;
  return cmd;
}
const hive = () => balls.hives[opt.side], aimEnd = () => hive().up * (flip ? -1 : 1);
const aimAngle = () => plan.angle + trim, front = () => s.y * aimEnd() > .85;      // front=CELLの口がある側にいる
const score = () => hive().tips * 20 + (hive().moving ? 0 : balls.inside(opt.side).length * 2);
const aimed = () => Math.abs(wrap(aimAngle() - s.h - s.turret)) < 2 / deg, ready = () => Math.abs(shooter.w - shooter.goal) < .012 * shooter.goal && Math.abs(hood - plan.el) < .01;
function shootStep(dt) {
  const want = held.has('Space') || padFire; plan = planShot(s, cfg, hive(), aimEnd());
  shooter.goal = balls.held.length || want ? plan.spin : 0; shooter.step(dt, s.volts); s.extraA = shooter.amps;
  const e = HOOD_SPEED / deg * dt; hood += Math.max(-e, Math.min(e, plan.el - hood)); wait = Math.max(0, wait - dt);
  if (want && !wait && balls.held.length && ready() && (manual !== null || aimed()) && fire(s, cfg, shooter, balls, hood)) { wait = SHOOT_ASSUMED.feed; stats.shots++; }
}
function tick(dt) {
  if (countdown > 0) { countdown -= dt; $('toast').textContent = countdown > 0 ? Math.ceil(countdown) : ''; return; }
  const left = opt.mode === 'match' ? 120 - time : Infinity; if (left <= 0) return finish();
  robot.advance(dt, input(), OBSTACLES); time += dt;
  const v = Math.hypot(s.vx, s.vy); stats.dist += v * dt; stats.top = Math.max(stats.top, v); if (Math.abs(wrap(aimAngle() - s.h - s.turret)) < 2 / deg) stats.aimed += dt;
  shootStep(dt); const hit = s.hit; balls.step(dt / 2, robot); balls.step(dt / 2, robot); s.hit = hit;
  if (s.hit && !stats.touching) stats.hits++; stats.touching = s.hit;
}
const cards = a => a.map(([n, v, u]) => `<div><span class="dim">${n}</span><b>${v}<small class="dim"> ${u}</small></b></div>`).join('');
function finish() {
  running = false; held.clear(); $('over').hidden = false;
  $('score').innerHTML = cards([['得点', score(), '点'], ['HIVEを傾けた', hive().tips, '回'], ['撃った球', stats.shots, '個'], ['走った距離', f(stats.dist), 'm'], ['最高の速さ', f(stats.top, 2), 'm/s'], ['狙いが合っていた時間', f(stats.aimed / 1.2, 0), '%'], ['壁や台に当たった', stats.hits, '回']]);
  entry = stats.fair ? { score: score(), tips: hive().tips, shots: stats.shots, side: opt.side } : null;
  $('entry').hidden = !entry; $('name').value = saved.name || ''; $('send').disabled = false; note(entry ? '' : '「部品と性能」の値を変えた試合は、ランキングに登録できません。');
  if (entry) $('name').focus();
}
// ---- ランキング ----
let entry = null, run = null;
const note = t => { $('note').textContent = t; }, standard = () => Object.keys(DEFAULTS).every(k => cfg[k] === DEFAULTS[k]);
$('entry').onsubmit = async e => {
  e.preventDefault(); const name = $('name').value.trim(); if (!entry || !name) return note('名前を入れてください。');
  saved.name = name; save(); $('send').disabled = true; note('登録しています…'); const sent = entry, from = run;
  try { const r = await submit(from, { ...sent, name }); if (entry === sent) { entry = null; $('entry').hidden = true; note(`${r.rank}位で登録しました。`); if (!$('over').hidden) showRank(r.id); } }
  catch (x) { if (entry === sent) { $('send').disabled = false; note(x.answered || !/fetch|offline|abort|timed/i.test(x.message) ? x.message : 'つながりませんでした。もう一度押してください。'); } }
};
async function showRank(mine) {
  open('rank'); $('rankNote').textContent = '読み込んでいます…'; $('rankList').replaceChildren(); const b = await board();
  $('rankNote').textContent = b.broken ? '全員共通のランキングを読み込めませんでした。少し待ってから開き直してください。' : (b.shared ? '全員共通のランキングです。' : 'サーバーがないため、この端末で出した記録だけを表示しています。') + (b.scores.length ? '同点は、撃った球が少ないほうが上です。' : 'まだ記録がありません。');
  if (b.broken || !b.scores.length) return;
  const row = (cells, tag) => { const tr = document.createElement('tr'); for (const [i, c] of cells.entries()) { const d = document.createElement(tag); d.textContent = c; if (i !== 1) d.className = 'num'; tr.append(d); } return tr; };
  $('rankList').append(row(['順位', '名前', '得点', '傾けた', '撃った球', '日付'], 'th'), ...b.scores.map((q, i) => { const tr = row([i + 1, q.name, q.score, q.tips, q.shots, new Date(q.at).toLocaleDateString('ja-JP')], 'td'); if (q.id === mine) tr.className = 'mine'; return tr; }));
  $('rankList').querySelector('.mine')?.scrollIntoView({ block: 'nearest' });
}
// ---- 視点 ---- ドラッグと J L T B で向き、ホイールと Z X で寄り引き。運転席は首を振り、ほかは機体（真上はフィールド）のまわりを回る
let look = null; const eye = new THREE.Vector3(), at = new THREE.Vector3(), arm = new THREE.Vector3(), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turnView = { yaw: 0, tilt: 0, zoom: 1 }, resetView = () => Object.assign(turnView, { yaw: 0, tilt: 0, zoom: 1 });
const moveView = (yaw, tilt, zoom = 1) => { turnView.yaw += yaw; turnView.tilt = clamp(turnView.tilt + tilt, -1.6, 1.6); turnView.zoom = clamp(turnView.zoom * zoom, .35, 2.2); };
function moveCamera(dt) {
  const c = Math.cos(s.h), n = Math.sin(s.h); let ease = 1; const seat = !running || view === 'driver';
  if (running && !dialog()) moveView((held.has('KeyJ') - held.has('KeyL')) * 1.6 * dt, (held.has('KeyT') - held.has('KeyB')) * 1.1 * dt, Math.exp((held.has('KeyX') - held.has('KeyZ')) * 1.2 * dt));
  if (seat) { const y = { left: .9, mid: 0, right: -.9 }[opt.stand] * S(); eye.set(-(FIELD / 2 + .75) * S(), y, 1.53); at.set(s.x * .5, s.y * .5, .55); camera.fov = 68; ease = 1 - Math.exp(-dt * 5); }
  else if (view === 'chase') { eye.set(s.x - 1.15 * c, s.y - 1.15 * n, .95); at.set(s.x + .35 * c, s.y + .35 * n, .2); camera.fov = 60; ease = 1 - Math.exp(-dt * 9); }
  else if (view === 'turret') { const a = s.h + s.turret, x = s.x + CAD.turretX * c, y = s.y + CAD.turretX * n; eye.set(x - .5 * Math.cos(a), y - .5 * Math.sin(a), .62); at.set(x + Math.cos(a), y + Math.sin(a), .75); camera.fov = 65; }
  else { eye.set(-.06 * S(), 0, 5.2); at.set(0, 0, 0); camera.fov = 48; }
  if (!look) look = { eye: eye.clone(), at: at.clone() }; look.eye.lerp(eye, ease); look.at.lerp(at, ease);
  eye.copy(look.eye); at.copy(look.at); const { yaw, tilt, zoom } = turnView;
  if (running && (yaw || tilt || zoom !== 1)) {
    if (!seat && view !== 'top') { at.x = s.x; at.y = s.y; at.z = .25; }                                   // 回るときの中心は機体
    arm.copy(at).sub(eye); if (!seat) arm.negate(); const r = arm.length(), az = Math.atan2(arm.y, arm.x) + yaw, up = Math.asin(arm.z / r);
    const el = seat ? clamp(up + tilt, -1.4, 1.2) : clamp(up - tilt, .06, 1.56), d = seat ? r : r * zoom; arm.set(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)).multiplyScalar(d);
    if (seat) { at.copy(eye).add(arm); camera.fov = clamp(68 * zoom, 18, 95); } else eye.copy(at).add(arm);
  }
  camera.position.copy(eye); camera.lookAt(at); camera.updateProjectionMatrix();
}
{ const v = $('view'); let from = null;
  v.addEventListener('pointerdown', e => { if (!running || dialog()) return; from = [e.clientX, e.clientY]; v.setPointerCapture(e.pointerId); });
  v.addEventListener('pointermove', e => { if (!from) return; const k = .005 * (view === 'driver' ? Math.min(1, turnView.zoom) : 1); moveView(-(e.clientX - from[0]) * k, -(e.clientY - from[1]) * k * (view === 'driver' ? 1 : -1)); from = [e.clientX, e.clientY]; });
  for (const n of ['pointerup', 'pointercancel']) v.addEventListener(n, () => from = null);
  v.addEventListener('wheel', e => { e.preventDefault(); if (running && !dialog()) moveView(0, 0, Math.exp(clamp(e.deltaY, -120, 120) * .0015)); }, { passive: false }); }
const axis = new THREE.Vector3(), turnBy = new THREE.Quaternion();
function drawBalls() { balls.list.forEach((b, i) => { const m = ballMeshes[i], dx = b.x - m.position.x, dy = b.y - m.position.y, d = Math.hypot(dx, dy); if (d > 1e-6) m.quaternion.premultiply(turnBy.setFromAxisAngle(axis.set(-dy / d, dx / d, 0), d / b.r)); m.position.set(b.x, b.y, b.z); m.visible = !b.out; }); for (const k of ['red', 'blue']) world.setHive(k, balls.hives[k].angle); }
function draw() {
  drawBalls();
  world.robot.position.set(s.x, s.y, 0); world.robot.rotation.z = s.h; world.turret.rotation.z = s.turret; s.wheels.forEach((w, i) => world.wheels[i].rotation.y = w.angle);
  const t = plan.target, len = Math.hypot(t[0] - s.x, t[1] - s.y) * .85; world.line.scale.x = len; world.line.position.x = len / 2 + .12;
  const e = wrap(aimAngle() - s.h - s.turret), ok = Math.abs(e) < 2 / deg; world.line.material.color.set(manual !== null ? 0xa3abb2 : ok ? 0x5fbf8a : 0xf0643c);
  if (running) {
    const left = opt.mode === 'match' ? Math.max(0, Math.ceil(120 - time)) : Math.floor(time); $('time').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    $('vSpeed').textContent = f(Math.hypot(s.vx, s.vy), 2) + ' m/s'; $('vSpin').textContent = f(Math.abs(s.yaw) * deg, 0) + ' °/s'; $('vTurret').textContent = f(Math.abs(s.turretRate) * deg, 0) + ' °/s';
    $('aim').className = 'lamp ' + (manual !== null ? '' : ok ? 'ok' : 'late'); $('aim').textContent = manual !== null ? '手動' : ok ? '狙いが合っている' : `あと ${f(Math.abs(e) * deg, 0)}°`;
    $('gun').setAttribute('transform', `rotate(${-s.turret * deg})`); $('goal').setAttribute('transform', `rotate(${-wrap(aimAngle() - s.h) * deg})`);
    $('vBalls').textContent = `${balls.held.length} / ${BALL.max}`; $('vRpm').textContent = f(shooter.w * 60 / 2 / Math.PI, 0) + ' rpm'; $('intake').textContent = balls.intake ? 'ON' : 'OFF'; $('vScore').textContent = score() + ' 点';
    const left8 = Math.floor(HOLDS - balls.load(opt.side)) + 1; $('vHive').textContent = hive().moving ? '傾いている' : `あと ${Math.max(0, left8)} 個`;
    const [cls, msg] = !balls.held.length ? ['', '球がない'] : !front() ? ['late', `CELLの口側（${aimEnd() * S() > 0 ? '左' : '右'}）へ回る`] : !plan.ok ? ['late', plan.dist < 1.2 ? '近すぎる' : '遠すぎる'] : !ready() ? ['late', '回転を合わせている'] : manual === null && !aimed() ? ['late', 'タレットを待っている'] : ['ok', '撃てる（スペース）']; $('shot').className = 'lamp ' + cls; $('shot').textContent = msg;
    const lim = cfg.turretLimit; $('limit').setAttribute('d', lim ? [-1, 1].map(k => `M${40 * Math.sin(k * lim / deg)} ${-40 * Math.cos(k * lim / deg)}L${49 * Math.sin(k * lim / deg)} ${-49 * Math.cos(k * lim / deg)}`).join('') : '');
    if (showInfo) $('info').innerHTML = `<table><tr><th>車輪</th><th>rpm</th><th>電流 A</th><th>滑り m/s</th></tr>${['左前', '右前', '左後', '右後'].map((n, i) => { const w = s.wheels[i]; return `<tr><td>${n}</td><td>${f(w.w * 60 / 2 / Math.PI, 0)}</td><td>${f(Math.abs(w.amps))}</td><td>${f(Math.abs(w.slip), 2)}</td></tr>`; }).join('')}<tr><th>電池</th><td></td><td>${f(s.amps)} A</td><td>${f(s.volts)} V</td></tr><tr><th>サーボ</th><td></td><td>${f(s.turretAmps)} A</td><td>${f(Math.abs(s.turretRate) * robot.derived.turretRatio * 60 / 2 / Math.PI, 0)} rpm</td></tr><tr><th>タレット角</th><td></td><td></td><td>${f(s.turret * deg, 0)}°</td></tr><tr><th>シューター</th><td>${f(shooter.w * 60 / 2 / Math.PI, 0)}</td><td>${f(shooter.amps)}</td><td>${f(ballSpeed(shooter.w, cfg), 1)}</td></tr><tr><th>フード</th><td></td><td></td><td>${f(hood * deg, 0)}°</td></tr><tr><th>ずらし</th><td></td><td></td><td>${f(trim * deg, 0)}°</td></tr></table>${s.saturated && manual === null ? '<span style="color:var(--accent)">タレットは最高速で追いかけ中</span>' : ''}`;
  }
  renderer.render(scene, camera);
}
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000 || 0); last = now;
  if (running && !paused && !dialog()) { carry += dt; while (carry >= .01 && running) { tick(.01); carry -= .01; } }
  moveCamera(dt); draw();
}
function resize() { const low = opt.quality === 'low'; renderer.setPixelRatio(low ? 1 : Math.min(2, devicePixelRatio)); renderer.setSize(innerWidth, innerHeight, false); world.sun.castShadow = !low; camera.aspect = innerWidth / innerHeight; }
addEventListener('resize', resize);
for (const g of document.querySelectorAll('[data-pick]')) { const paint = () => g.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === opt[g.dataset.pick]); b.setAttribute('aria-pressed', b.dataset.v === opt[g.dataset.pick]); }); g.onclick = e => { const v = e.target.dataset.v; if (!v) return; opt[g.dataset.pick] = v; save(); paint(); resize(); reset(); }; paint(); }

// ---- 部品と性能 ----
const fields = [['servo', 'タレットのサーボ', Object.entries(SERVOS).map(([k, v]) => [k, v.name.replace('Smart Robot Servo V2 ', '')])], ['servoVolts', 'サーボの電圧', [[5, '5 V（Control / Expansion Hub）'], [6, '6 V（Servo Hub 標準）'], [7.4, '7.4 V（Servo Hub 最大）']]],
  ['servoCount', 'サーボの数', [[1, '1個'], [2, '2個']]], ['pinion', 'サーボギア', [[15, '15T（購入リスト）'], [17, '17T（CADの形）'], [20, '20T'], [30, '30T']]], ['turretLimit', 'タレットの可動範囲', [[90, '±90°'], [135, '±135°'], [180, '±180°'], [0, '無制限']]],
  ['driveOut', '車輪側プーリー', [[32, '32T'], [36, '36T'], [42, '42T（CAD）'], [48, '48T']]], ['mass', '機体の重さ kg', [8, 19.05, .5]], ['grip', '車輪の摩擦係数', [.3, 1.2, .05]], ['battery', '電池の電圧 V', [10.5, 13.5, .1]], ['hood', '撃ち上げ角', [[0, '51〜77° 自動（元のゲーム）'], [HOOD_CAD, '30°（CADのライナー）'], [45, '45° 固定'], [60, '60° 固定']]], ['shotEff', '球の速さの比', [.5, 1, .01]]];
$('settings').innerHTML = fields.map(([k, n, o]) => `<label>${n}${Array.isArray(o[0]) ? `<select data-k="${k}">${o.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>` : `<input type="number" data-k="${k}" min="${o[0]}" max="${o[1]}" step="${o[2]}">`}</label>`).join('');
$('settings').onchange = e => { stats.fair = false; const k = e.target.dataset.k, o = fields.find(q => q[0] === k)[2]; let v = e.target.value; if (k !== 'servo') { v = Number(v); if (!Array.isArray(o[0])) v = Math.max(o[0], Math.min(o[1], v || DEFAULTS[k])); } cfg[k] = v; save(); robot.refresh(); renderParts(); };
$('defaults').onclick = () => { stats.fair = false; Object.assign(cfg, DEFAULTS); save(); robot.refresh(); renderParts(); };
function renderParts() {
  for (const el of $('settings').querySelectorAll('[data-k]')) el.value = cfg[el.dataset.k];
  const d = derive(cfg), b = bench(cfg), rpm = w => w * 60 / 2 / Math.PI, sv = SERVOS[cfg.servo];
  $('result').innerHTML = cards([['前後の最高速', f(b.forward.top, 2), 'm/s'], ['左右の最高速', f(b.strafe.top, 2), 'm/s'], ['最高速の95%まで', f(b.forward.rise, 2), '秒'], ['車体の旋回', f(b.spin.top * deg, 0), '°/s'], ['タレットの旋回', f(b.turret.top * deg, 0), '°/s'], ['タレット 90°', f(b.t90, 2), '秒'], ['タレット 180°', f(b.t180, 2), '秒']]);
  const rows = [['走行モーター ×4', MOTOR.name, '1150 rpm、7.9 kg·cm、9.2 A（12 V時）'], ['走行ベルト', `HTD 16T → ${cfg.driveOut}T`, `減速比 ${f(d.driveRatio, 3)}、車輪は無負荷 ${f(rpm(d.wheelFree), 0)} rpm`], ['車輪 ×4', 'goBILDA GripForce メカナム 104 mm', `円周 326.7 mm → 無負荷 ${f(d.speedFree, 2)} m/s（12 V時）`],
    ['押す力', 'モーター4個 / 床の摩擦', `モーター ${f(d.motorForce, 0)} N、摩擦の上限 ${f(d.gripForce, 0)} N → ${d.motorForce > d.gripForce ? '先に車輪が滑る' : '先にモーターが止まる'}`],
    [`タレットのサーボ ×${cfg.servoCount}`, `${sv.name}（${sv.sku}）`, `${cfg.servoVolts} Vで無負荷 ${f(rpm(d.servo.free), 0)} rpm、停止トルク ${f(d.servo.stall / KGCM)} kg·cm`], ['タレットのギア', `サーボ ${cfg.pinion}T → 中継 20T`, `比 ${f(20 / cfg.pinion, 3)}`], ['タレットのベルト', 'HTD 16T → リング100T、ベルト130T', '比 6.25'],
    ['タレット全体', `減速比 ${f(d.turretRatio, 2)}`, `無負荷 ${f(d.turretFree * deg, 1)} °/s、停止トルク ${f(d.turretTorque)} N·m`], ['シューターのモーター ×2', SHOOT_MOTOR.name, '6000 rpm、1.47 kg·cm、9.2 A（12 V時）'], ['シューターのベルトとホイール', 'GT2 30T → 30T、直径 50.8 mm', `表面 ${f(topSpin(cfg.battery) * SHOOT_CAD.wheelR)} m/s、球はその半分 × ${cfg.shotEff} → 最大 ${f(ballSpeed(topSpin(cfg.battery), cfg), 1)} m/s`],
    ['フライホイール', '鉄の円板 84 × 8 mm、ギア 40T → 20T', `ホイールの2倍で回る。ホイール軸で見た慣性 ${f(SPIN_J * 1000, 2)} g·m²`], ['車体の寸法', 'CADで測定', `全長 ${f((CAD.front - CAD.back) * 1000, 0)}、幅 ${f(CAD.side * 2000, 0)}、高さ ${f(CAD.height * 1000, 0)} mm、軸距 260、左右の車輪 312 mm`]];
  $('table').innerHTML = '<tr><th>部分</th><th>部品</th><th>計算</th></tr>' + rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
  $('assume').textContent = `実機で測っていないため仮に置いた値: 重さ ${cfg.mass} kg（CADの体積と材質から概算）、摩擦係数 ${cfg.grip}、タレットの慣性 ${ASSUMED.turretInertia} kg·m²（概算）、タレットの摩擦 ${ASSUMED.turretFriction} N·m、ギアとベルトの効率 ${ASSUMED.beltEff * 100}% / ${ASSUMED.turretEff * 100}%、電池の内部抵抗 ${ASSUMED.batteryR} Ω、可動範囲。電流制限（ポート2つで2 A）は計算に入れていません。球を撃つ部分では、撃ち上げ角51〜77°、球の速さ（5500 rpmで5.6 m/s）、球の重さ24.9 g、HIVEが傾く量（POLLEN 8個ぶん）が元のゲームの値です。球を送る間隔 ${SHOOT_ASSUMED.feed} 秒、吸い込みの時間、はね返り、ばらつきは仮の値です。`;
}
$('keys').innerHTML = [['走る', [['W A S D', '奥・左・手前・右へ走る（運転席から見た向き）', '左スティック'], ['Q E', '左・右に回る', '右スティック'], ['Shift', 'ゆっくり動く', 'LT']]],
  ['拾う・撃つ', [['スペース', '撃つ（押し続ける）', 'LB'], ['I', '吸い込みのON/OFF', 'RB'], ['O', '狙う側を反対にする', 'A'], ['← →', 'タレットの狙いを1°ずらす', '十字'], ['U', 'ずらしを0に戻す', ''], ['P + ← →', 'タレットを手で回す', 'BACK + 十字'], ['P + O', 'タレットを自動に戻す', 'BACK + A']]],
  ['視点', [['ドラッグ', '見る向きを変える（J L T B でも動く）', ''], ['ホイール', '寄る・引く（Z X でも動く）', ''], ['V', '運転席 → 機体の後ろ → タレット → 真上', ''], ['R', '視点を元に戻す', '']]],
  ['そのほか', [['Enter', '一時停止と再開', ''], ['Delete', '最初からやり直す', ''], ['F', '左上の操作説明を出す・消す', ''], ['C', 'くわしい数値を出す・消す', ''], ['H', 'この説明', ''], ['G', '全画面', ''], ['Esc', 'メニューへ', '']]]]
  .map(([t, rows]) => `<h2>${t}</h2><div class="keys">${rows.map(r => `<kbd>${r[0]}</kbd><span>${r[1]}</span><span>${r[2]}</span>`).join('')}</div>`).join('');
$('start').onclick = $('again').onclick = begin; $('menuBtn').onclick = toMenu; $('partsBtn').onclick = $('partsBtn2').onclick = () => open('parts'); $('helpBtn').onclick = $('helpBtn2').onclick = () => open('help'); $('rankBtn').onclick = $('rankBtn2').onclick = () => showRank();
document.querySelector('[data-menu]').onclick = toMenu; for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => { b.closest('.veil').hidden = true; b.blur(); };
if (['localhost', '127.0.0.1'].includes(location.hostname)) window.sim = { turnView, camera, setTime: t => { time = t; }, balls, shooter, held, plan: () => plan, score, world, tick, robot, cfg, opt, setView: v => { view = v; look = null; } };
reset(); resize(); requestAnimationFrame(frame);

import { buildScene } from './scene.js';
import { derive, bench, DEFAULTS, SERVOS, MOTOR, CAD, ASSUMED, FIELD, wrap, KGCM } from './physics.js';
import { BALL, KINDS } from './balls.js';
import { SHOOT_MOTOR, SHOOT_CAD, SHOOT_ASSUMED, HOOD_CAD, SPIN_J, ballSpeed, topSpin } from './shooter.js';
import { HOLDS } from './hive.js';
import { createGame } from './game.js';
import { AUTOS } from './auto.js';
import { LINES, TIMES, checkName } from './match.js';
import { board, startRun, submit } from './rank.js';
import { ACTIONS, keyDefaults, padDefaults, keyName, padName, label, load, assign } from './keys.js';
import { wake, play } from './sound.js';
const $ = id => document.getElementById(id), deg = 180 / Math.PI, f = (v, n = 1) => v.toFixed(n);
let saved = {}; try { saved = JSON.parse(localStorage.homura || '{}') || {}; } catch {}
const opt = { drill: 'free', side: 'red', stand: 'mid', quality: 'high', sound: 'on', auto: 'all', ...saved.opt }, cfg = { ...DEFAULTS, ...saved.cfg };
if (!Object.hasOwn(AUTOS, opt.auto)) opt.auto = 'all';
let nick = typeof saved.name === 'string' ? saved.name : '';
const keys = load(saved.keys, keyDefaults, v => typeof v === 'string'), pads = load(saved.pads, padDefaults, v => v === null || Number.isInteger(v));
const save = () => { try { localStorage.homura = JSON.stringify({ opt, cfg, name: nick, keys, pads }); } catch {} };
const world = buildScene($('view')), { THREE, renderer, scene, camera } = world, game = createGame(cfg), { robot, balls, shooter } = game, s = robot.state, ballMeshes = KINDS.map(world.addBall);
const views = ['driver', 'chase', 'turret', 'top'], names = { driver: '運転席', chase: '機体の後ろ', turret: 'タレット', top: '真上' }, PERIODS = { FREE: '運転', AUTO: 'AUTO', TRANSITION: '移行', TELEOP: 'TELEOP', SETTLE: '球が止まるのを待つ' };
let view = 'driver', ranked = false, running = false, paused = false, countdown = 0, last = 0, carry = 0, showInfo = false, showTips = true, fair = true, run = null, entry = null, cued = 0;
const held = new Set(), has = id => held.has(keys[id]) || padHeld.has(id), S = () => game.side === 'red' ? 1 : -1, hive = () => game.hive;
let padHeld = new Set();
const standard = () => Object.keys(DEFAULTS).every(k => cfg[k] === DEFAULTS[k]);
const PLAY = ['clock', 'tools', 'hud', 'tips', 'info'], BOXES = ['menu', 'setup', 'parts', 'conf', 'over', 'rank'];
const dialog = () => BOXES.some(i => !$(i).hidden);
const close = () => { for (const i of BOXES) $(i).hidden = true; };

// ---- メニューと始め方 ----
function toMenu() { running = false; held.clear(); close(); for (const i of PLAY) $(i).hidden = true; clearFlash(); $('menu').hidden = false; look = null; }
function setup(match) {
  ranked = match; close(); $('setup').hidden = false; $('setupTitle').textContent = match ? '試合' : '練習'; $('drillRow').hidden = match; $('nameRow').hidden = !match; $('name').value = nick; $('setupNote').textContent = '';
  $('fairNote').hidden = !match || standard(); paintSetup();
}
function paintSetup() { $('autoRow').hidden = !ranked && opt.drill !== 'auto'; $('autoText').textContent = AUTOS[opt.auto][1]; $('auto').value = opt.auto; if (!running) game.reset(ranked ? 'match' : opt.drill, opt.side, opt.auto); }
function restart() {
  game.reset(ranked ? 'match' : opt.drill, opt.side, opt.auto); fair = standard(); run = ranked && fair ? startRun() : null; paused = false; carry = 0; cued = 0; look = null; resetView(); clearFlash(); countdown = ranked || opt.drill === 'auto' ? 3 : 0;
}
function begin() {
  if (ranked) { const n = checkName($('name').value); if (n.problem) { $('setupNote').textContent = n.problem; $('name').focus(); return; } nick = n.name; save(); }
  document.activeElement?.blur(); wake(); close(); running = true; restart(); for (const i of PLAY) $(i).hidden = i === 'tips' ? !showTips : i === 'info' ? !showInfo : false;
}
const tilt = d => { if (has('hand')) return; game.trim += d / deg; };
const actions = {
  view() { view = views[(views.indexOf(view) + 1) % views.length]; look = null; resetView(); flash(names[view]); }, viewReset() { resetView(); flash('視点を戻した', 700); },
  tips() { showTips = !showTips; $('tips').hidden = !showTips; }, info() { showInfo = !showInfo; $('info').hidden = !showInfo; }, conf() { open('conf'); },
  full() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()?.catch(() => flash('ここでは全画面にできません')); },
  pause() { paused = !paused; $('toast').textContent = paused ? '一時停止' : ''; }, retry: restart,
  other() { if (has('hand')) game.manual = null; else { game.flip = !game.flip; flash(game.flip ? '反対側を狙う' : '元の側を狙う', 700); } },
  intake() { balls.intake = !balls.intake; flash(balls.intake ? '吸い込み ON' : '吸い込み OFF', 700); }, trim0() { game.trim = 0; flash('ずらしを0に', 700); }, trimL() { tilt(1); }, trimR() { tilt(-1); },
};
let flashId; function clearFlash() { clearTimeout(flashId); $('toast').textContent = ''; $('toast').style.fontSize = ''; }
function flash(t, ms = 900) { $('toast').textContent = t; $('toast').style.fontSize = '30px'; clearTimeout(flashId); flashId = setTimeout(() => { $('toast').textContent = paused ? '一時停止' : ''; $('toast').style.fontSize = ''; }, ms); }
function open(id) { held.clear(); $(id).hidden = false; if (id === 'parts') renderParts(); if (id === 'conf') renderKeys(); }

// ---- 入力 ----
let waiting = null;                                                  // 割り当て待ちの欄 { id, pad }
addEventListener('keydown', e => {
  if (waiting) { e.preventDefault(); if (!waiting.pad && e.code && e.code !== 'Escape' && !e.metaKey) { const id = waiting.id, used = assign(keys, id, e.code); save(); $('confNote').textContent = `「${label(id)}」を ${keyName(e.code)} にしました。` + (used ? `「${label(used)}」は ${keyName(keys[used])} に入れ替えました。` : ''); } else $('confNote').textContent = '変更をやめました。'; const { id, pad } = waiting; waiting = null; renderKeys(id, pad); return; }
  if (e.ctrlKey && !Object.values(keys).includes(e.code) || e.metaKey || e.altKey) return;
  if (e.code === 'Escape') { const top = ['rank', 'parts', 'conf'].find(i => !$(i).hidden); if (top) { shut(top); return; } if (running || !$('setup').hidden || !$('over').hidden) toMenu(); return; }
  if (!running || dialog()) return; if (e.target.closest?.('button') && ['Enter', 'Space'].includes(e.code)) return;
  const id = Object.keys(keys).find(k => keys[k] === e.code); if (!id && !/^Arrow|^Space/.test(e.code)) return;
  e.preventDefault(); if (id && (!e.repeat || id.startsWith('trim'))) actions[id]?.(); held.add(e.code);
});
addEventListener('keyup', e => held.delete(e.code)); addEventListener('blur', () => held.clear());
const shut = id => { $(id).hidden = true; if (!running && ['menu', 'setup', 'over'].every(i => $(i).hidden)) $('menu').hidden = false; };
const getPad = () => { try { return [...(navigator.getGamepads?.() || [])].find(Boolean); } catch {} };   // 埋め込み表示では禁止されていて例外になることがある
let padBefore = [], pad = null;
function readPad() {                                                 // 毎フレーム1回。押した瞬間の操作もここで行う
  pad = getPad(); const now = pad ? pad.buttons.map(b => b.pressed) : [], hit = now.findIndex((v, i) => v && !padBefore[i]);
  if (waiting?.pad && hit >= 0) { const id = waiting.id, used = assign(pads, id, hit); save(); waiting = null; $('confNote').textContent = `「${label(id)}」を ${padName(hit)} にしました。` + (used ? `「${label(used)}」は ${padName(pads[used])} に入れ替えました。` : ''); renderKeys(id, true); padBefore = now; return; }
  padHeld = new Set(Object.keys(pads).filter(id => pads[id] !== null && now[pads[id]]));
  if (running && !dialog()) for (const id of padHeld) if (!padBefore[pads[id]]) actions[id]?.();
  padBefore = now;
}
function user() {
  const dz = i => { const v = pad?.axes[i] || 0; return Math.abs(v) < .08 ? 0 : v; }, slow = has('slow');
  let up = has('up') - has('down') - dz(1), right = has('right') - has('left') + dz(0), turn = has('turnL') - has('turnR') - dz(2);
  const m = Math.max(1, Math.hypot(up, right)), q = slow ? .35 : 1; up *= q / m; right *= q / m; turn = Math.max(-1, Math.min(1, turn)) * q;
  const wx = up * S(), wy = -right * S(), c = Math.cos(s.h), n = Math.sin(s.h);   // 運転席から見た向き → 機体の向き
  return { f: c * wx + n * wy, l: c * wy - n * wx, t: turn, swing: has('hand') ? has('trimL') - has('trimR') : 0, shoot: has('shoot') };
}
const CUES = { START: 'AUTO 開始', AUTO_END: 'AUTO 終わり', TELEOP: 'TELEOP 開始', END: '試合終了' }, cue = (sound, text) => { if (opt.sound === 'on') play(sound); if (text) flash(text, 1300); };
function tick(dt) {
  if (countdown > 0) { countdown -= dt; $('toast').textContent = countdown > 0 ? Math.ceil(countdown) : ''; return; }
  game.step(dt, user); for (const c of game.cues.splice(0)) cue(c, CUES[c]);
  const { phase, left } = game.phase, n = phase === 'TRANSITION' && left <= 3 ? Math.ceil(left) : phase === 'TELEOP' && left <= 20 ? 20 : 0;
  if (n && n !== cued) cue(n === 20 ? 'LAST' : 'COUNT', n === 20 ? '残り20秒' : String(n)); cued = n; if (game.done) finish();
}
const cards = a => a.map(([n, v, u]) => `<div><span class="dim">${n}</span><b>${v}<small class="dim"> ${u}</small></b></div>`).join('');
function finish() {
  running = false; held.clear(); clearFlash(); for (const i of PLAY) $(i).hidden = true; $('over').hidden = false; const c = game.counts(), q = game.stats, match = game.mode === 'match';
  const lines = LINES.filter(l => match || l.period === 'AUTO'), sum = p => lines.filter(l => l.period === p).reduce((t, l) => t + c[l.key] * l.each, 0);
  $('overTitle').textContent = `${match ? '' : 'AUTO '}${game.score}点`; $('overSide').textContent = `${game.side === 'red' ? '赤' : '青'}アライアンス・${AUTOS[opt.auto][0]}`;
  $('lines').innerHTML = [...new Set(lines.map(l => l.period))].map(p => `<tr class="period"><th>${p}</th><td></td><td>${sum(p)}</td></tr>` + lines.filter(l => l.period === p).map(l => `<tr><th>${l.name}</th><td>${l.unit ? c[l.key] + l.unit : c[l.key] ? 'できた' : ''}</td><td>${c[l.key] * l.each}</td></tr>`).join('')).join('');
  $('score').innerHTML = cards([['撃った球', q.shots, '個'], ['最高の速さ', f(q.top, 2), 'm/s'], ['走った距離', f(q.dist), 'm'], ['壁や台に当たった', q.hits, '回']]);
  entry = match && fair ? { counts: c, side: game.side, score: game.score } : null; $('send').hidden = !entry; $('send').disabled = false; $('send').textContent = `「${nick}」でランキングに載せる`; note(match && !fair ? '「部品と性能」の値を変えた試合は、ランキングに載せられません。' : ''); ($('send').hidden ? $('again') : $('send')).focus();
}
// ---- ランキング ----
const note = t => { $('note').textContent = t; };
$('send').onclick = async () => {
  if (!entry) return; $('send').disabled = true; note('登録しています…'); const sent = entry;
  try { const r = await submit(run, { ...sent, name: nick }); if (entry !== sent) return; entry = null; $('send').hidden = true; note(`${r.rank}位で載りました。`); if (!$('over').hidden) showRank(r.id); }
  catch (x) { if (entry === sent) { $('send').disabled = false; note(x.answered || !/fetch|offline|abort|timed/i.test(x.message) ? x.message : 'つながりませんでした。もう一度押してください。'); } }
};
async function showRank(mine) {
  open('rank'); $('menu').hidden = true; $('rankNote').textContent = '読み込んでいます…'; $('rankList').replaceChildren(); const b = await board();
  $('rankNote').textContent = b.broken ? 'ランキングを読み込めませんでした。少し待ってから開き直してください。' : (b.shared ? '全員共通のランキングです。' : 'サーバーがないため、この端末の記録だけを表示しています。') + (b.scores.length ? '' : 'まだ記録がありません。');
  if (b.broken || !b.scores.length) return; let place = 0;
  const row = (cells, tag) => { const tr = document.createElement('tr'); for (const [i, c] of cells.entries()) { const d = document.createElement(tag); d.textContent = c; if (i !== 1) d.className = 'num'; tr.append(d); } return tr; };
  $('rankList').append(row(['順位', 'ニックネーム', '点', 'TIP', '日付'], 'th'), ...b.scores.map((q, i) => { if (!i || q.score !== b.scores[i - 1].score) place = i + 1; const tr = row([place, q.name, q.score, q.tips, new Date(q.at).toLocaleDateString('ja-JP')], 'td'); if (q.id === mine) tr.className = 'mine'; return tr; }));
  $('rankList').querySelector('.mine')?.scrollIntoView({ block: 'nearest' });
}
// ---- 操作設定 ----
function renderKeys(id, isPad) {
  $('keys').innerHTML = ACTIONS.map(([t, list]) => `<tr class="period"><th>${t}</th><td>キーボード</td><td>コントローラー</td></tr>` + list.map(([a, name, , p]) => `<tr><th>${name}</th><td><button data-key="${a}">${keyName(keys[a])}</button></td><td>${typeof p === 'string' ? p : `<button data-pad="${a}">${padName(pads[a])}</button>`}</td></tr>`).join('')).join('');
  $('padState').textContent = getPad() ? 'コントローラーがつながっています。' : 'コントローラーが見つかりません。つないだら、どれかボタンを押してください。'; renderTips();
  if (id) $('keys').querySelector(`[data-${isPad ? 'pad' : 'key'}="${id}"]`)?.focus();
}
$('keys').onclick = e => { const b = e.target.closest('button'); if (!b) return; renderKeys(); const isPad = !!b.dataset.pad, id = b.dataset.pad || b.dataset.key; waiting = { id, pad: isPad }; const now = $('keys').querySelector(`[data-${isPad ? 'pad' : 'key'}="${id}"]`); now.textContent = isPad ? 'ボタンを押す…' : 'キーを押す…'; now.classList.add('on'); now.blur(); $('confNote').textContent = 'やめるときは Esc を押します。'; };
$('keysReset').onclick = () => { Object.assign(keys, keyDefaults); Object.assign(pads, padDefaults); save(); renderKeys(); $('confNote').textContent = '初期値に戻しました。'; };
function renderTips() {
  const k = (...a) => a.map(i => keyName(keys[i])).join(' '), rows = [[k('up', 'left', 'down', 'right'), '走る'], [k('turnL', 'turnR'), '回る'], [k('shoot'), '撃つ（押し続ける）'], [k('intake'), '吸い込みのON/OFF'], ['ドラッグ', '見る向き'], ['ホイール', '寄る・引く'], [k('view') + ' / ' + k('viewReset'), '視点の切替 / 戻す'], [k('conf'), '操作設定'], [k('tips'), 'この説明を消す']], html = l => l.map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('');
  $('tips').innerHTML = html(rows); $('short').innerHTML = html(rows.slice(0, 7));
}

// ---- 視点 ---- ドラッグと J L T B で向き、ホイールと Z X で寄り引き。運転席は首を振り、ほかは機体（真上はフィールド）のまわりを回る
let look = null; const eye = new THREE.Vector3(), at = new THREE.Vector3(), arm = new THREE.Vector3(), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const turnView = { yaw: 0, tilt: 0, zoom: 1 }, resetView = () => Object.assign(turnView, { yaw: 0, tilt: 0, zoom: 1 });
const moveView = (yaw, tilt, zoom = 1) => { turnView.yaw += yaw; turnView.tilt = clamp(turnView.tilt + tilt, -1.6, 1.6); turnView.zoom = clamp(turnView.zoom * zoom, .35, 2.2); };
function moveCamera(dt) {
  const c = Math.cos(s.h), n = Math.sin(s.h); let ease = 1; const seat = !running || view === 'driver';
  if (running && !dialog()) moveView((has('lookL') - has('lookR')) * 1.6 * dt, (has('lookU') - has('lookD')) * 1.1 * dt, Math.exp((has('far') - has('near')) * 1.2 * dt));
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
  const t = game.plan.target, len = Math.hypot(t[0] - s.x, t[1] - s.y) * .85; world.line.scale.x = len; world.line.position.x = len / 2 + .12;
  const e = wrap(game.angle - s.h - s.turret), ok = Math.abs(e) < 2 / deg; world.line.material.color.set(game.manual !== null ? 0xa3abb2 : ok ? 0x5fbf8a : 0xf0643c);
  if (running) {
    const { phase, left: rest } = game.phase, left = phase === 'FREE' ? Math.floor(rest) : Math.ceil(rest - 1e-6); $('mode').textContent = paused ? '一時停止' : PERIODS[phase]; $('clock').classList.toggle('hurry', phase === 'TELEOP' && rest <= 20); $('time').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    $('vSpeed').textContent = f(Math.hypot(s.vx, s.vy), 2) + ' m/s'; $('vSpin').textContent = f(Math.abs(s.yaw) * deg, 0) + ' °/s'; $('vTurret').textContent = f(Math.abs(s.turretRate) * deg, 0) + ' °/s';
    $('aim').className = 'lamp ' + (game.manual !== null ? '' : ok ? 'ok' : 'late'); $('aim').textContent = game.manual !== null ? '手動' : ok ? '狙いが合っている' : `あと ${f(Math.abs(e) * deg, 0)}°`;
    $('gun').setAttribute('transform', `rotate(${-s.turret * deg})`); $('goal').setAttribute('transform', `rotate(${-wrap(game.angle - s.h) * deg})`);
    $('vBalls').textContent = `${balls.held.length} / ${BALL.max}`; $('vRpm').textContent = f(shooter.w * 60 / 2 / Math.PI, 0) + ' rpm'; $('intake').textContent = balls.intake ? 'ON' : 'OFF'; $('vScore').textContent = `${game.score} 点・TIP ${hive().tips}回`;
    const left8 = Math.floor(HOLDS - balls.load(game.side)) + 1; $('vHive').textContent = hive().moving ? '傾いている' : `あと ${Math.max(0, left8)} 個`;
    const [cls, msg] = !balls.held.length ? ['', '球がない'] : !game.front ? ['late', `CELLの口側（${game.end * S() > 0 ? '左' : '右'}）へ回る`] : !game.plan.ok ? ['late', game.plan.dist < 1.2 ? '近すぎる' : '遠すぎる'] : !game.ready ? ['late', '回転を合わせている'] : game.manual === null && !game.aimed ? ['late', 'タレットを待っている'] : ['ok', '撃てる（' + keyName(keys.shoot) + '）']; $('shot').className = 'lamp ' + cls; $('shot').textContent = msg;
    const lim = cfg.turretLimit; $('limit').setAttribute('d', lim ? [-1, 1].map(k => `M${40 * Math.sin(k * lim / deg)} ${-40 * Math.cos(k * lim / deg)}L${49 * Math.sin(k * lim / deg)} ${-49 * Math.cos(k * lim / deg)}`).join('') : '');
    if (showInfo) $('info').innerHTML = `<table><tr><th>車輪</th><th>rpm</th><th>電流 A</th><th>滑り m/s</th></tr>${['左前', '右前', '左後', '右後'].map((n, i) => { const w = s.wheels[i]; return `<tr><td>${n}</td><td>${f(w.w * 60 / 2 / Math.PI, 0)}</td><td>${f(Math.abs(w.amps))}</td><td>${f(Math.abs(w.slip), 2)}</td></tr>`; }).join('')}<tr><th>電池</th><td></td><td>${f(s.amps)} A</td><td>${f(s.volts)} V</td></tr><tr><th>サーボ</th><td></td><td>${f(s.turretAmps)} A</td><td>${f(Math.abs(s.turretRate) * robot.derived.turretRatio * 60 / 2 / Math.PI, 0)} rpm</td></tr><tr><th>タレット角</th><td></td><td></td><td>${f(s.turret * deg, 0)}°</td></tr><tr><th>シューター</th><td>${f(shooter.w * 60 / 2 / Math.PI, 0)}</td><td>${f(shooter.amps)}</td><td>${f(ballSpeed(shooter.w, cfg), 1)}</td></tr><tr><th>フード</th><td></td><td></td><td>${f(game.hood * deg, 0)}°</td></tr><tr><th>ずらし</th><td></td><td></td><td>${f(game.trim * deg, 0)}°</td></tr></table>${s.saturated && game.manual === null ? '<span style="color:var(--accent)">タレットは最高速で追いかけ中</span>' : ''}`;
  }
  renderer.render(scene, camera);
}
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(.1, (now - last) / 1000 || 0); last = now; readPad();
  if (running && !paused && !dialog()) { carry += dt; while (carry >= .01 && running) { tick(.01); carry -= .01; } }
  moveCamera(dt); draw();
}
function resize() { const low = opt.quality === 'low'; renderer.setPixelRatio(low ? 1 : Math.min(2, devicePixelRatio)); renderer.setSize(innerWidth, innerHeight, false); world.sun.castShadow = !low; camera.aspect = innerWidth / innerHeight; }
addEventListener('resize', resize);
$('auto').innerHTML = Object.entries(AUTOS).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join(''); $('auto').onchange = e => { opt.auto = e.target.value; save(); paintSetup(); };
for (const g of document.querySelectorAll('[data-pick]')) { const paint = () => g.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === opt[g.dataset.pick]); b.setAttribute('aria-pressed', b.dataset.v === opt[g.dataset.pick]); }); g.onclick = e => { const v = e.target.dataset.v; if (!v) return; opt[g.dataset.pick] = v; save(); paint(); resize(); look = null; if (!$('setup').hidden) paintSetup(); }; paint(); }

// ---- 部品と性能 ----
const fields = [['servo', 'タレットのサーボ', Object.entries(SERVOS).map(([k, v]) => [k, v.name.replace('Smart Robot Servo V2 ', '')])], ['servoVolts', 'サーボの電圧', [[5, '5 V（Control / Expansion Hub）'], [6, '6 V（Servo Hub 標準）'], [7.4, '7.4 V（Servo Hub 最大）']]],
  ['servoCount', 'サーボの数', [[1, '1個'], [2, '2個']]], ['pinion', 'サーボギア', [[15, '15T（購入リスト）'], [17, '17T（CADの形）'], [20, '20T'], [30, '30T']]], ['turretLimit', 'タレットの可動範囲', [[90, '±90°'], [135, '±135°'], [180, '±180°'], [0, '無制限']]],
  ['driveOut', '車輪側プーリー', [[32, '32T'], [36, '36T'], [42, '42T（CAD）'], [48, '48T']]], ['mass', '機体の重さ kg', [8, 19.05, .5]], ['grip', '車輪の摩擦係数', [.3, 1.2, .05]], ['battery', '電池の電圧 V', [10.5, 13.5, .1]], ['hood', '撃ち上げ角', [[0, '51〜77° 自動（元のゲーム）'], [HOOD_CAD, '30°（CADのライナー）'], [45, '45° 固定'], [60, '60° 固定']]], ['shotEff', '球の速さの比', [.5, 1, .01]]];
$('settings').innerHTML = fields.map(([k, n, o]) => `<label>${n}${Array.isArray(o[0]) ? `<select data-k="${k}">${o.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>` : `<input type="number" data-k="${k}" min="${o[0]}" max="${o[1]}" step="${o[2]}">`}</label>`).join('');
$('settings').onchange = e => { fair = false; const k = e.target.dataset.k, o = fields.find(q => q[0] === k)[2]; let v = e.target.value; if (k !== 'servo') { v = Number(v); if (!Array.isArray(o[0])) v = Math.max(o[0], Math.min(o[1], v || DEFAULTS[k])); } cfg[k] = v; save(); robot.refresh(); renderParts(); };
$('defaults').onclick = () => { fair = false; Object.assign(cfg, DEFAULTS); save(); robot.refresh(); renderParts(); };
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
$('setupForm').onsubmit = e => { e.preventDefault(); begin(); }; $('again').onclick = begin;
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => ({ match: () => setup(true), drill: () => setup(false), rank: () => showRank(), conf: () => open('conf'), parts: () => open('parts'), menu: toMenu })[b.dataset.go]();
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => { waiting = null; b.blur(); shut(b.closest('.veil').id); };
if (['localhost', '127.0.0.1'].includes(location.hostname)) window.sim = { game, held, tick, turnView, camera, cfg, opt, keys, get running() { return running; } };
renderTips(); resize(); requestAnimationFrame(frame);

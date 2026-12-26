// 試合: 時間、得点、AUTO。 node test-match.mjs
import assert from 'node:assert/strict'; import { DEFAULTS } from './src/physics.js'; import { createGame } from './src/game.js';
import { total, validCounts, phaseAt, zone, inZone, offWall, checkName, LINES, TOTAL } from './src/match.js';
const zero = Object.fromEntries(LINES.map(l => [l.key, 0]));
assert.equal(total({ leave: 1, autoPark: 1, autoTips: 1, teleopTips: 5, cells: 3, garden: 2, teleopPark: 1 }), 3 + 5 + 20 + 100 + 6 + 2 + 5);
assert(validCounts(zero)); for (const bad of [null, {}, { ...zero, leave: 2 }, { ...zero, teleopTips: 31 }, { ...zero, cells: 1.5 }, { ...zero, garden: -1 }]) assert(!validCounts(bad));
assert.deepEqual([0, 29.99, 30, 37.99, 38, 157.99, 158].map(t => phaseAt(t).phase), ['AUTO', 'AUTO', 'TRANSITION', 'TRANSITION', 'TELEOP', 'TELEOP', 'SETTLE']); assert.equal(TOTAL, 158);
const sq = (x, y, r = .2) => [[x + r, y], [x, y + r], [x - r, y], [x, y - r]];
assert(inZone(sq(-1.7, 1), zone('loading', 'red')) && !inZone(sq(-1.3, 1), zone('loading', 'red')) && inZone(sq(1.7, -1), zone('loading', 'blue')) && !inZone(sq(-1.7, 1), zone('loading', 'blue'))); assert(offWall(sq(0, 0)) && !offWall(sq(-1.63, 0)));
assert.equal(checkName(' ほむら  太郎 ').name, 'ほむら 太郎'); assert.equal(checkName('Ｈｏｍｕｒａ').name, 'Homura'); for (const bad of ['', '   ', '--', '<b>', 'a'.repeat(13), '090123456', '\u202Eabc', 5]) assert(checkName(bad).problem, String(bad));
const sums = {}; const RUNS = Number(process.env.RUNS || 2);
for (const kind of ['all', 'load', 'stay']) for (const side of process.argv[2] ? [process.argv[2]] : ['red', 'blue']) for (let n = 0; n < (kind === 'all' ? RUNS : 1); n++) {
  let seed = 97 + n * 31, asked = 0; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, G = createGame({ ...DEFAULTS }, rnd); G.reset('match', side, kind); const seen = [];
  while (G.time < 38.5) { G.step(.01, () => { asked++; assert(G.time >= 37.99, 'AUTO中に人の操作が使われた'); return { f: 0, l: 0, t: 0, shoot: false }; }); seen.push(...G.cues.splice(0)); }
  assert.deepEqual(seen, ['START', 'AUTO_END', 'TELEOP']); assert(asked > 0); const c = G.counts(); (sums[kind + ' ' + side] ??= []).push(`${c.leave}${c.autoPark} TIP${c.autoTips} 撃${G.stats.shots} 当${G.stats.hits}`);
  assert.equal(c.leave, kind === 'stay' ? 0 : 1); if (kind !== 'stay') assert.equal(c.autoPark, 1); if (n === 0) { if (kind !== 'stay') assert(c.autoTips >= 1); G.time = 150; let guard = 0;   // 残りのTELEOPは長いので飛ばす
    while (!G.done && guard++ < 1700) G.step(.01, () => ({ f: 0, l: 0, t: 0, shoot: false })); assert(G.done && G.time >= TOTAL && G.time < TOTAL + 8.1); assert(validCounts(G.counts())); assert.equal(G.score, total(G.counts())); assert.deepEqual(G.cues, ['END']); }
}
{ // AUTOだけの練習: 30秒で終わり、AUTOの得点だけを数える
  let seed = 5; const G = createGame({ ...DEFAULTS }, () => (seed = seed * 16807 % 2147483647) / 2147483647); G.reset('auto', process.argv[2] || 'blue', 'load'); while (!G.done) { assert(G.time < 30.1); G.step(.01, () => assert.fail('人の操作が使われた')); }
  const c = G.counts(); assert(c.leave && c.autoPark && c.autoTips === 1 && !c.cells && !c.garden); assert.equal(G.score, 28); }
console.log(sums); console.log('試合 OK');

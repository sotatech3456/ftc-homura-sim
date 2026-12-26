// ランキングの検査。wrangler dev を一時的に立ち上げ、手元のデータベースで試す
import { spawn } from 'node:child_process'; import assert from 'node:assert/strict'; import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { LINES, total } from './src/match.js';
const counts = o => ({ ...Object.fromEntries(LINES.map(l => [l.key, 0])), leave: 1, teleopTips: 2, ...o }), good = { counts: counts(), side: 'red' };
const port = 8791, base = `http://localhost:${port}`, dir = mkdtempSync(join(tmpdir(), 'homura-'));
const p = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', port, '--persist-to', dir, '--var', 'MIN_RUN_MS:1500'], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
let log = ''; for (const o of [p.stdout, p.stderr]) o.on('data', d => log += d);
const wait = ms => new Promise(r => setTimeout(r, ms)), post = async (path, body, headers = {}) => { const r = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) }); return [r.status, await r.json()]; }, list = async () => (await (await fetch(base + '/api/scores')).json()).scores;
try {
  for (let i = 0; ; i++) { try { if ((await fetch(base + '/api/scores')).ok) break; } catch {} if (i > 100) throw new Error('起動しない\n' + log); await wait(300); }
  assert.match(await (await fetch(base + '/')).text(), /^<!DOCTYPE html>/); assert.deepEqual(await list(), []);
  const runs = []; for (let i = 0; i < 4; i++) runs.push((await post('/api/start', {}))[1].run);
  assert.equal((await post('/api/scores', { ...good, name: 'A', run: runs[0] }))[0], 409);            // 早すぎる
  await wait(1700);
  const add = (i, name, o) => post('/api/scores', { ...good, ...o, name, run: runs[i] });
  assert.equal((await add(0, 'A'))[1].rank, 1); assert.equal((await add(0, 'A'))[0], 409);            // 2回目は使えない
  assert.equal((await add(1, 'B', { score: 9999 }))[1].rank, 1);                                      // 送られた点は使わず、同点は同じ順位
  assert.equal((await add(2, 'C', { counts: counts({ teleopTips: 1 }) }))[1].rank, 3);
  for (const [name, o] of [['<b>', {}], [' ', {}], ['D', { counts: counts({ teleopTips: 99 }) }], ['D', { counts: null }], ['D', { side: 'x' }]]) assert.equal((await add(3, name, o))[0], 400);
  assert.deepEqual((await list()).map(q => [q.name, q.score, q.tips]), [['A', total(counts()), 2], ['B', 43, 2], ['C', 23, 1]]);
  assert.equal((await post('/api/start', {}, { origin: 'https://example.com' }))[0], 403);
  let limited = false; for (let i = 0; i < 25 && !limited; i++) limited = (await post('/api/start', {}))[0] === 429; assert(limited, '回数の制限が効いていない');
  console.log('ランキング OK');
} finally { p.kill(); await new Promise(r => p.once('exit', r)); rmSync(dir, { recursive: true, force: true }); }

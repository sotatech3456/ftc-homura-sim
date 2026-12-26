// ランキングの検査。wrangler dev を一時的に立ち上げ、手元のデータベースで試す
import { spawn } from 'node:child_process'; import assert from 'node:assert/strict'; import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { cleanName, validScore } from './worker/index.js';
const good = { score: 46, tips: 2, shots: 20, side: 'red' };
assert.equal(cleanName('  ほむら\u0000\n  太郎 '), 'ほむら 太郎'); assert.equal([...cleanName('🔥'.repeat(20))].length, 12); assert.equal(cleanName(5), '');
assert(validScore(good)); assert(validScore({ score: 6, tips: 0, shots: 0, side: 'blue' })); for (const bad of [{ score: 45 }, { score: 9999 }, { tips: 1.5 }, { tips: 0 }, { shots: -1 }, { side: 'x' }]) assert(!validScore({ ...good, ...bad }), JSON.stringify(bad));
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
  assert.equal((await add(1, '<b>B</b>', { shots: 12 }))[1].rank, 1);                                 // 同点は撃った球が少ないほうが上
  assert.equal((await add(2, 'C', { score: 20, tips: 1 }))[1].rank, 3); assert.equal((await add(3, ' '))[0], 400); assert.equal((await add(3, 'D', { score: 45 }))[0], 400);
  assert.deepEqual((await list()).map(q => q.name), ['<b>B</b>', 'A', 'C']);
  assert.equal((await post('/api/start', {}, { origin: 'https://example.com' }))[0], 403);
  let limited = false; for (let i = 0; i < 25 && !limited; i++) limited = (await post('/api/start', {}))[0] === 429; assert(limited, '回数の制限が効いていない');
  console.log('ランキング OK');
} finally { p.kill(); await new Promise(r => p.once('exit', r)); rmSync(dir, { recursive: true, force: true }); }

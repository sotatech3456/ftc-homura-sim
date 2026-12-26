// ランキングのAPI。画面そのもの（dist/）は Cloudflare が静的ファイルとして返す
//   POST /api/start   試合の開始を記録して番号を返す
//   POST /api/scores  { run, name, side, counts } を登録して { id, rank } を返す。点はここで計算する
//   GET  /api/scores  上位50件
import { checkName, validCounts, total, LINES, TOTAL } from '../src/match.js';
const MAX_AGE = 2 * 60 * 60 * 1000, TOP = 50;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const tables = db => db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, at INTEGER NOT NULL)'),
  db.prepare('CREATE TABLE IF NOT EXISTS matches (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, score INTEGER NOT NULL, tips INTEGER NOT NULL, side TEXT NOT NULL, counts TEXT NOT NULL, at INTEGER NOT NULL)'),
  db.prepare('CREATE INDEX IF NOT EXISTS best_matches ON matches (score DESC, id)'),
]);
async function api(request, env, path) {
  const db = env.DB, now = Date.now(), least = Number(env.MIN_RUN_MS ?? (TOTAL - 1) * 1000);
  if (path === '/api/scores' && request.method === 'GET') {
    await tables(db);
    return json({ scores: (await db.prepare('SELECT id, name, score, tips, side, at FROM matches ORDER BY score DESC, id LIMIT ?').bind(TOP).all()).results });
  }
  if (request.method !== 'POST') return json({ error: 'not found' }, 404);
  const from = request.headers.get('origin'); if (from && from !== new URL(request.url).origin) return json({ error: 'forbidden' }, 403);
  if (env.LIMIT && !(await env.LIMIT.limit({ key: request.headers.get('cf-connecting-ip') || 'local' })).success) return json({ error: '回数が多すぎます。1分ほど待ってください' }, 429);
  if (path === '/api/start') {
    await tables(db); const id = crypto.randomUUID();
    await db.batch([db.prepare('DELETE FROM runs WHERE at < ?').bind(now - MAX_AGE), db.prepare('INSERT INTO runs VALUES (?, ?)').bind(id, now)]);
    return json({ run: id });
  }
  if (path === '/api/scores') {
    const text = await request.text(); let b; try { b = text.length < 1000 && JSON.parse(text); } catch {}
    if (!b || typeof b.run !== 'string' || !validCounts(b.counts) || !['red', 'blue'].includes(b.side)) return json({ error: '記録の形が正しくありません' }, 400);
    const { name, problem } = checkName(b.name); if (problem) return json({ error: problem }, 400);
    // 番号は1回だけ使える。試合の時間がたっていないものは受け付けない
    const used = await db.prepare('DELETE FROM runs WHERE id = ? AND at <= ? AND at >= ? RETURNING id').bind(b.run, now - least, now - MAX_AGE).first();
    if (!used) return json({ error: 'この試合は登録できません（登録済みか、時間切れです）' }, 409);
    const score = total(b.counts), counts = JSON.stringify(b.counts, Object.keys(b.counts).filter(k => LINES.some(l => l.key === k)));
    const { id } = await db.prepare('INSERT INTO matches (name, score, tips, side, counts, at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id').bind(name, score, b.counts.autoTips + b.counts.teleopTips, b.side, counts, now).first();
    const { n } = await db.prepare('SELECT COUNT(*) n FROM matches WHERE score > ?').bind(score).first();
    return json({ id, rank: n + 1 });
  }
  return json({ error: 'not found' }, 404);
}
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname; if (!path.startsWith('/api/')) return env.ASSETS.fetch(request);
    try { return await api(request, env, path); } catch (e) { console.error(e); return json({ error: 'サーバーのエラーです' }, 500); }
  },
};

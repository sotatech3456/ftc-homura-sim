// ランキングのAPI。画面そのもの（dist/）は Cloudflare が静的ファイルとして返す
//   POST /api/start   試合の開始を記録して番号を返す
//   POST /api/scores  { run, name, score, tips, shots, side } を登録して { id, rank } を返す
//   GET  /api/scores  上位50件
const MAX_AGE = 2 * 60 * 60 * 1000, TOP = 50, NAME = 12;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
const tables = db => db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, at INTEGER NOT NULL)'),
  db.prepare('CREATE TABLE IF NOT EXISTS scores (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, score INTEGER NOT NULL, tips INTEGER NOT NULL, shots INTEGER NOT NULL, side TEXT NOT NULL, at INTEGER NOT NULL)'),
  db.prepare('CREATE INDEX IF NOT EXISTS best ON scores (score DESC, shots, id)'),
]);
export const cleanName = v => typeof v === 'string' ? [...v.normalize('NFKC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, NAME).join('') : '';
export const validScore = b => whole(b.tips, 30) && whole(b.shots, 400) && whole(b.score, 700) && (b.side === 'red' || b.side === 'blue')
  && b.score >= b.tips * 20 && b.score <= b.tips * 20 + 40 && b.score % 2 === 0;   // 1球も撃たなくても、最初から入っている球の6点がある

async function api(request, env, path) {
  const db = env.DB, now = Date.now(), least = Number(env.MIN_RUN_MS ?? 118000);
  if (path === '/api/scores' && request.method === 'GET') {
    await tables(db);
    return json({ scores: (await db.prepare('SELECT id, name, score, tips, shots, side, at FROM scores ORDER BY score DESC, shots, id LIMIT ?').bind(TOP).all()).results });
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
    const name = b && cleanName(b.name); if (!b || typeof b.run !== 'string' || !validScore(b)) return json({ error: '記録の形が正しくありません' }, 400);
    if (!name) return json({ error: '名前を入れてください' }, 400);
    // 番号は1回だけ使える。2分たっていない試合は受け付けない
    const used = await db.prepare('DELETE FROM runs WHERE id = ? AND at <= ? AND at >= ? RETURNING id').bind(b.run, now - least, now - MAX_AGE).first();
    if (!used) return json({ error: 'この試合は登録できません（登録済みか、時間切れです）' }, 409);
    const { id } = await db.prepare('INSERT INTO scores (name, score, tips, shots, side, at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id').bind(name, b.score, b.tips, b.shots, b.side, now).first();
    const { n } = await db.prepare('SELECT COUNT(*) n FROM scores WHERE score > ?1 OR (score = ?1 AND (shots < ?2 OR (shots = ?2 AND id < ?3)))').bind(b.score, b.shots, id).first();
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

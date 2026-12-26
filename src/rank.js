// ランキング。サーバー（worker/）があれば全員共通、なければこの端末だけの記録
const KEY = 'homuraScores';
const call = async (path, body) => {
  const r = await fetch(path, { signal: AbortSignal.timeout(10000), ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  if (!r.headers.get('content-type')?.includes('json')) throw new Error('offline');
  const d = await r.json(); if (!r.ok) throw Object.assign(new Error(d.error || '登録できませんでした'), { answered: true }); return d;
};
const local = () => { try { const a = JSON.parse(localStorage[KEY] || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const order = (a, b) => b.score - a.score || a.shots - b.shots || a.at - b.at;
export async function board() {
  try { return { shared: true, scores: (await call('api/scores')).scores }; } catch (e) { return { shared: false, broken: !!e.answered, scores: local() }; }
}
export function startRun() { return call('api/start', {}).then(d => ({ run: d.run }), e => ({ error: e.answered ? e.message : '', offline: !e.answered })); }
export async function submit(started, entry) {
  const s = await started;
  if (s.run) return { shared: true, ...await call('api/scores', { ...entry, run: s.run }) };
  if (!s.offline) throw new Error(s.error);
  const row = { ...entry, id: Date.now(), at: Date.now() }, all = [...local(), row].sort(order).slice(0, 50);
  try { localStorage[KEY] = JSON.stringify(all); } catch { throw new Error('この環境では記録を保存できません'); }
  return { shared: false, id: row.id, rank: all.indexOf(row) + 1 };
}

// 試合の時間と得点（BIOBUZZ マニュアル）。画面とランキングのサーバーの両方が使う
const H = 3.6575 / 2;
export const TIMES = { auto: 30, transition: 8, teleop: 120 }, TOTAL = TIMES.auto + TIMES.transition + TIMES.teleop;
export const LINES = [   // 種類, 名前, 1つの点, ありえる最大, 単位, 期間
  ['leave', 'LEAVE（壁から離れた）', 3, 1, '', 'AUTO'], ['autoPark', 'PARK（AUTOの終わり）', 5, 1, '', 'AUTO'], ['autoTips', 'HIVEのTIP', 20, 10, '回', 'AUTO'],
  ['teleopTips', 'HIVEのTIP', 20, 30, '回', 'TELEOP'], ['cells', 'CELLに残った球', 2, 20, '個', 'TELEOP'], ['garden', 'GARDENの球', 1, 30, '個', 'TELEOP'], ['teleopPark', 'PARK（試合の終わり）', 5, 1, '', 'TELEOP'],
].map(([key, name, each, most, unit, period]) => ({ key, name, each, most, unit, period }));
export const total = c => LINES.reduce((t, l) => t + c[l.key] * l.each, 0);
export const validCounts = c => !!c && typeof c === 'object' && LINES.every(l => Number.isInteger(c[l.key]) && c[l.key] >= 0 && c[l.key] <= l.most);
export function phaseAt(t) {
  if (t < TIMES.auto) return { phase: 'AUTO', left: TIMES.auto - t };
  if (t < TIMES.auto + TIMES.transition) return { phase: 'TRANSITION', left: TIMES.auto + TIMES.transition - t };
  return t < TOTAL ? { phase: 'TELEOP', left: TOTAL - t } : { phase: 'SETTLE', left: 0 };
}
// [x最小, x最大, y最小, y最大]。青は赤を中心で半回転した場所
export const zone = (name, side) => { const [a, b, c, d] = { loading: [-H, -H + .2795, .6225, 1.2065], garden: [-H, -H + .584, -H, -H + .051] }[name]; return side === 'red' ? [a, b, c, d] : [-b, -a, -d, -c]; };
export const offWall = poly => poly.every(([x, y]) => H - Math.max(Math.abs(x), Math.abs(y)) > .005);
export function inZone(poly, [a, b, c, d]) {                      // 機体の一部でも入っているか（凸どうしの重なり）
  const box = [[a, c], [b, c], [b, d], [a, d]];
  const split = (p, q) => p.some(([x, y], i) => { const [u, v] = p[(i + 1) % p.length], side = ([m, n]) => (u - x) * (n - y) - (v - y) * (m - x), own = Math.sign(p.reduce((s, r) => s + side(r), 0)); return q.every(r => side(r) * own <= 0); });
  return !split(poly, box) && !split(box, poly);
}
export const inGarden = (b, [x0, x1, y0, y1]) => !b.held && !b.out && b.z < .3 && Math.hypot(b.x - Math.max(x0, Math.min(x1, b.x)), b.y - Math.max(y0, Math.min(y1, b.y))) < b.r;
const NAME = 12;
export function checkName(text) {
  const name = typeof text === 'string' ? text.normalize('NFKC').replace(/\s+/g, ' ').trim() : '';
  if (!name) return { problem: 'ニックネームを入れてください。' };
  if ([...name].length > NAME) return { problem: `${NAME}文字までにしてください。` };
  if (!/^[\p{sc=Hira}\p{sc=Kana}\p{sc=Han}A-Za-z0-9ー・_ -]+$/u.test(name) || !/[^ー・_ -]/.test(name)) return { problem: '使えるのは、ひらがな、カタカナ、漢字、英数字、- _ ・ です。' };
  if (name.replace(/\D/g, '').length > 5) return { problem: '数字は5つまでです（電話番号などを防ぐため）。' };
  return { name };
}

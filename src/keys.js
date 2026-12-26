// 操作の一覧と割り当て。画面の「操作設定」で変えられる
export const ACTIONS = [   // 名前, 説明, キー, パッドのボタン（null は割り当てなし、文字はスティック）
  ['走る', [['up', '奥へ走る', 'KeyW', '左スティック'], ['down', '手前へ走る', 'KeyS', '左スティック'], ['left', '左へ走る', 'KeyA', '左スティック'], ['right', '右へ走る', 'KeyD', '左スティック'], ['turnL', '左に回る', 'KeyQ', '右スティック'], ['turnR', '右に回る', 'KeyE', '右スティック'], ['slow', 'ゆっくり動く', 'ShiftLeft', 6]]],
  ['拾う・撃つ', [['shoot', '撃つ（押し続ける）', 'Space', 4], ['intake', '吸い込みのON/OFF', 'KeyI', 5], ['other', '狙う側を反対にする', 'KeyO', 0], ['trimL', '狙いを左へ1°ずらす', 'ArrowLeft', 14], ['trimR', '狙いを右へ1°ずらす', 'ArrowRight', 15], ['trim0', '狙いのずらしを0に戻す', 'KeyU', null], ['hand', 'タレットを手で回す（押しながら「ずらす」。「反対にする」で自動に戻る）', 'KeyP', 8]]],
  ['視点', [['view', '視点を切り替える', 'KeyV', 3], ['viewReset', '視点を元に戻す', 'KeyR', null], ['lookL', '左を見る', 'KeyJ', null], ['lookR', '右を見る', 'KeyL', null], ['lookU', '上を見る', 'KeyT', null], ['lookD', '下を見る', 'KeyB', null], ['near', '寄る', 'KeyZ', null], ['far', '引く', 'KeyX', null]]],
  ['そのほか', [['pause', '一時停止と再開', 'Enter', 9], ['retry', 'やり直す', 'Delete', null], ['tips', '左上の操作説明を出す・消す', 'KeyF', null], ['info', 'くわしい数値を出す・消す', 'KeyC', null], ['conf', '操作設定を開く', 'KeyH', null], ['full', '全画面', 'KeyG', null]]],
];
const all = ACTIONS.flatMap(([, list]) => list), pick = i => Object.fromEntries(all.map(a => [a[0], a[i]]));
export const keyDefaults = pick(2), padDefaults = Object.fromEntries(all.filter(a => typeof a[3] !== 'string').map(a => [a[0], a[3]]));
export const label = id => all.find(a => a[0] === id)[1];
const NAMES = { Space: 'スペース', ShiftLeft: '左Shift', ShiftRight: '右Shift', ControlLeft: '左Ctrl', ControlRight: '右Ctrl', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Enter: 'Enter', Delete: 'Delete', Backspace: 'Backspace', Tab: 'Tab', Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Backquote: '`' };
export const keyName = code => code ? NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'テンキー') : 'なし';
export const padName = b => typeof b === 'string' ? b : b === null || b === undefined ? 'なし' : ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'BACK', 'START', '左スティック押し', '右スティック押し', '十字 上', '十字 下', '十字 左', '十字 右', 'ホーム'][b] ?? `ボタン${b}`;
export const load = (saved, defaults, ok) => Object.fromEntries(Object.entries(defaults).map(([id, d]) => [id, saved && ok(saved[id]) ? saved[id] : d]));
// 同じ欄どうしで重なったら、前に使っていたほうと入れ替える
export function assign(map, id, value) { const used = Object.keys(map).find(k => k !== id && map[k] === value && value !== null); if (used) map[used] = map[id]; map[id] = value; return used; }

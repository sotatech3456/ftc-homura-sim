// 試合の合図。ブラウザの機能で音を作るので、音のファイルは要らない
const NOTES = { START: [[660, 0, .5]], AUTO_END: [[440, 0, .25], [330, .28, .4]], COUNT: [[520, 0, .1]], TELEOP: [[660, 0, .12], [880, .15, .5]], LAST: [[880, 0, .1], [880, .16, .1], [880, .32, .2]], END: [[300, 0, .9]] };
let ctx = null;
export function wake() { try { ctx ??= new AudioContext(); ctx.resume().catch(() => {}); } catch { ctx = null; } }
export function play(name) {
  if (ctx?.state !== 'running') return;
  for (const [hz, from, long] of NOTES[name] ?? []) { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + from; o.type = 'triangle'; o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18, t + .01); g.gain.setValueAtTime(.18, t + long - .04); g.gain.linearRampToValueAtTime(0, t + long); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + long); }
}

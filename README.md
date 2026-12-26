# Homura ドライバー練習

FTC（BIOBUZZ）のロボット Homura の運転を、ブラウザで練習する3Dゲームです。機体の形はCADから、走る速さ・タレットの回転・球の速さは部品のスペックから計算しています。AUTO 30秒とTELEOP 2分の試合の得点は、全員共通のランキングに載せられます。

**遊ぶ: https://homura-sim.homura-sim.workers.dev**

[hokage-sim](https://hokage-sim.pages.dev/) を参考にした非公式の練習用ゲームで、FIRST や元のゲームの作者とは関係ありません。

## 操作

| キー | 動き | ゲームパッド |
|---|---|---|
| W A S D | 走る（運転席から見た向き） | 左スティック |
| Q E | 左・右に回る | 右スティック |
| Shift | ゆっくり動く | LT |
| スペース（押し続ける） | 撃つ | LB |
| I | 吸い込みのON/OFF | RB |
| O | 狙う側を反対にする | A |
| ← → / U | 狙いを1°ずらす / 0に戻す | 十字 |
| P + ← → / P + O | タレットを手で回す / 自動に戻す | BACK + 十字 / A |
| ドラッグ、J L T B | 見る向きを変える | |
| ホイール、Z X | 寄る・引く | |
| V / R | 視点を切り替える / 元に戻す | Y / なし |
| H / F / C | 操作設定 / 左上の説明 / くわしい数値 | |
| Enter / Delete / Esc / G | 一時停止 / やり直し / メニュー / 全画面 | START / なし |

キーとボタンは、ゲームの「操作設定」で変えられます。

## 試合と得点

AUTO 30秒（自動で動く）→ 移行 8秒 → TELEOP 2分の順に進みます。

| 項目 | 点 |
|---|---|
| LEAVE（AUTOの終わりに壁から離れている） | 3 |
| PARK（AUTOと試合の終わりに、LOADING ZONEに入っている） | 各5 |
| HIVEのTIP（1回傾く） | 20 |
| 最後に上のCELLに残った球 | 1個2 |
| 最後にGARDENにある球 | 1個1 |

FLOWERの得点、反則、ほかのロボットはありません。

## 手元で動かす

Node.js 22以上が必要です。

```bash
npm install
npm run dev
```

http://localhost:8137 で開きます。ランキングは手元のデータベースに保存されます。検査は `npm test` です。

## 公開する

Cloudflare Workers に置きます（無料のアカウントで使えます）。

```bash
npx wrangler login
npm run deploy
```

ランキングのデータベース（D1）は最初の `deploy` で自動的に作られます。`dist/index.html` だけをほかの場所に置いても遊べますが、その場合のランキングはその端末だけの記録になります。

### ランキングの記録を消す

```bash
npx wrangler d1 execute homura-sim-ranking --remote --command "SELECT id, name, score FROM matches ORDER BY id DESC LIMIT 20"
npx wrangler d1 execute homura-sim-ranking --remote --command "DELETE FROM matches WHERE id = 番号"
```

### ランキングの不正対策

試合の開始をサーバーが記録し、試合の時間がたっていない登録、同じ試合の2回目の登録、ありえない回数を断ります。TIPなどの回数はブラウザで数えるため、プログラムを書いて送られた偽の記録までは防げません。

## 中身

- `src/physics.js` 走行とタレット、`src/shooter.js` `src/shot.js` 球を撃つ計算、`src/balls.js` `src/hive.js` 球とHIVE
- `src/match.js` 試合の時間と得点、`src/auto.js` AUTOの動き、`src/game.js` 試合を進める部分
- `src/scene.js` 3D表示、`src/main.js` 画面、`src/keys.js` 操作の割り当て、`src/sound.js` 合図の音、`src/rank.js` ランキングの読み書き
- `src/model.bin` `src/model.json` CADから変換した機体の形
- `worker/index.js` ランキングのサーバー、`wrangler.jsonc` その設定

重さ、摩擦、球を送る間隔などは実機で測っていない仮の値です。ゲームの「部品と性能」に一覧があります。

## 変更を提案する

だれでも提案できます。GitHubで右上の Fork を押して自分用のコピーを作り、直してから Pull request を送ってください。取り込む前に `npm test` が通ることを確かめます。

## ライセンス

[MIT](LICENSE) です。著作権表示を残せば、だれでも自由に使い、直し、配れます。機体の形（`src/model.bin`）に含まれる市販部品の形の権利は、それぞれのメーカーにあります。

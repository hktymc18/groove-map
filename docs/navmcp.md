# NAVIGATOR カレンダーの接続（リモート MCP サーバー）

Claude（claude.ai のカスタム接続・Claude Duet など）から、使ってよい人の NAVIGATOR の **予定と ToDo を見る・足す・変える** ための接続（ToDo は完了にもできる）。

- 中身：`functions/navmcp.js`（入口は `functions/index.js` の `navMcp`）
- テスト：`node tools/test/tests/navmcp_test.js`（にせのデータベース・架空データ）
- 使える人：オーナーの2人（`functions/navmcp.js` の `ALLOWED`）はいつでも。ほかの人は **アカウント管理 › 設定 › 新機能のテスト「Claude との接続」** で決める（`appConfig/features.flags.mcp`。デプロイはいらない）。
  停止・承認待ち・受付の名簿で無効・公開範囲の外の人は使えない（使うたびに確かめる。「使える」の答えだけ最大1分覚える）
- 道具：予定は `list_events`・`find_free_time`（空いている時間）・`create_event`・`update_event`、ToDo は `list_todos`・`create_todo`・`update_todo`（`done: true` で完了）、日程表は `send_schedule`
- できないこと：消す・ユニオン予定・メンバーだけに出す予定や ToDo・ごみ箱や先送り／削除にした ToDo・ほかの人のデータ

## しくみ

- ログインは OAuth（MCP の決まり）。Claude で接続を追加すると、この関数のログイン画面が開く。
  NAVIGATOR のメールとパスワードを入れると、Firebase Auth で確かめて、使ってよい人だけ Claude に戻す。
  パスワードは Claude に渡らない。Claude に渡るのは期限付きの合い言葉（1時間・取り直し用は30日）だけ。
- Claude の戻り先として許すのは `https://claude.ai` と `https://claude.com` の `/api/mcp/auth_callback` だけ。
- 予定と ToDo はアプリと同じ `maps/{uid}/events/{id}` に入る（ToDo は `type: 'task'`。`updatedBy: 'claude'` の印付き）。
  ToDo の一覧は「まだ終わっていない物」だけを読む（`type == task` かつ `done == false`）。期限切れ・今日・明日・それ以降・期限なしに分けて返す。
  Claude で完了にしても、アプリで完了にした時の MAP の実績 +1 などはしない。
  通知（プッシュ）の予約もアプリと同じ `notifQueue` に入れる。
- 接続の記録は `mcpClients`・`mcpAuth`（合い言葉そのものではなく SHA-256 のハッシュ）。
  ルールに書いていないので、アプリ（ブラウザ）からは読み書きできない（関数だけ）。
- 一度に見られる期間は31日まで（読み過ぎ防止）。
- 日程表（COM のハウディの日程表）：使う人がスクショを Claude に送って「この日程表を NAVIGATOR に送って」と頼むと、`send_schedule` が
  `maps/{uid}/meta/hwDraft` に下書きを置く（**カレンダーには入れない**）。アプリが見つけて確かめの画面を出し、本人が「入れる」を押すとユニオン予定に入る（app.js の v957）。
  使えるのは、新機能のテスト「日程表からまとめて入れる」（`flags.hwimp`）の人のうち、ユニオン予定を入れられる人（管理者・兼務の管理者・予定係）だけ。
- 空いている時間（`find_free_time`）は、時刻のある自分の予定を引いて出す。終日・2日以上の予定は引かずに横に書く。**ユニオン予定は入っていない**（返事にもそう書く）。
- ログインの試し過ぎ：15分で、同じメール8回・同じ IP 60回まで（`mcpLimit`。メールと IP はハッシュ）。
- 期限が切れた記録（`mcpAuth`・`mcpLimit`・30日ログインしなかった `mcpClients`）は、合い言葉を出すついでに10件ずつ消す。
- アプリの 設定 ›「Claude との接続」は `/app/status`・`/app/disconnect` を呼ぶ（Firebase の ID トークンで本人を確かめる。その人の `mcpAuth` を全部消すと、すぐ使えなくなる）。

## デプロイ（オーナーが Cloud Shell で。Functions は自動デプロイされない）

```bash
git -C groove-map pull
cd groove-map && firebase deploy --only functions:navMcp
cd ~
```

- 出てきた **`https://navmcp-…-an.a.run.app`** の URL を使う（`…cloudfunctions.net/navMcp` の方は使わない。ログインの案内の場所がずれるため）。
  出てこない時は、Google Cloud コンソール → Cloud Run → `navmcp` の URL。
- 動いているかの確認：ブラウザで `https://navmcp-…-an.a.run.app/` を開くと「NAVIGATOR カレンダーの接続です」と出る。

## 使う人がやること（Claude に追加。アプリの 設定 ›「Claude との接続」にも同じ案内がある）

1. claude.ai → 設定 → コネクタ（https://claude.ai/customize/connectors）→「カスタムコネクタを追加」
2. URL に `https://navmcp-…-an.a.run.app/mcp` を入れて追加 →「接続」
3. NAVIGATOR のログイン画面が開くので、いつものメールとパスワード →「ログインして許可する」

道具を足した時（2026-12 に ToDo を足した）は、デプロイし直すだけで使える。Claude 側で道具が増えない時は、コネクタの画面で接続し直す。

## 止めたい時

- 本人が切る：アプリの 設定 ›「Claude との接続」›「Claude との接続を切る」
- 1人だけ止める：新機能のテスト「Claude との接続」の「先に見られる人」から外す（最大1分で止まる）
- 全員をすぐ止める：Firebase コンソール → Firestore → `mcpAuth` の中を消す（Claude は次からログインし直しになる）
- ずっと止める： `firebase functions:delete navMcp --region asia-northeast1`

## 費用

- Firestore：1回の問い合わせで、合い言葉の確認1件＋その期間の予定の数（数十件）。朝と夜のまとめなら1人1日300件くらいの見込み（100人で約3万件。無料枠は1日5万件）。広げる時は「利用状況」で実際の数を見る。
- Cloud Functions：呼び出しは無料枠（月200万回）の中。使っていない時は0台（費用なし）。

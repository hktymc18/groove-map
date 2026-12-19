# NAVIGATOR カレンダーの接続（リモート MCP サーバー）

Claude（claude.ai のカスタム接続・Claude Duet など）から、決まった人の NAVIGATOR の **予定と ToDo を見る・足す・変える** ための接続（ToDo は完了にもできる）。

- 中身：`functions/navmcp.js`（入口は `functions/index.js` の `navMcp`）
- テスト：`node tools/test/tests/navmcp_test.js`（にせのデータベース・架空データ）
- 使える人：`functions/navmcp.js` の `ALLOWED`（Firebase Auth の uid）。今は馬越さんと北斗（オーナーの2人）。人を足す時はここに uid を足して、デプロイし直す
- 道具：予定は `list_events`・`create_event`・`update_event`、ToDo は `list_todos`・`create_todo`・`update_todo`（`done: true` で完了）
- できないこと：消す・ユニオン予定・メンバーだけに出す予定や ToDo・ごみ箱や先送り／削除にした ToDo・ほかの人のデータ

## しくみ

- ログインは OAuth（MCP の決まり）。Claude で接続を追加すると、この関数のログイン画面が開く。
  NAVIGATOR のメールとパスワードを入れると、Firebase Auth で確かめて、`ALLOWED` の人だけ Claude に戻す。
  パスワードは Claude に渡らない。Claude に渡るのは期限付きの合い言葉（1時間・取り直し用は30日）だけ。
- Claude の戻り先として許すのは `https://claude.ai` と `https://claude.com` の `/api/mcp/auth_callback` だけ。
- 予定と ToDo はアプリと同じ `maps/{uid}/events/{id}` に入る（ToDo は `type: 'task'`。`updatedBy: 'claude'` の印付き）。
  ToDo の一覧は「まだ終わっていない物」だけを読む（`type == task` かつ `done == false`）。期限切れ・今日・明日・それ以降・期限なしに分けて返す。
  Claude で完了にしても、アプリで完了にした時の MAP の実績 +1 などはしない。
  通知（プッシュ）の予約もアプリと同じ `notifQueue` に入れる。
- 接続の記録は `mcpClients`・`mcpAuth`（合い言葉そのものではなく SHA-256 のハッシュ）。
  ルールに書いていないので、アプリ（ブラウザ）からは読み書きできない（関数だけ）。
- 一度に見られる期間は31日まで（読み過ぎ防止）。

## デプロイ（オーナーが Cloud Shell で。Functions は自動デプロイされない）

```bash
git -C groove-map pull
cd groove-map && firebase deploy --only functions:navMcp
cd ~
```

- 出てきた **`https://navmcp-…-an.a.run.app`** の URL を使う（`…cloudfunctions.net/navMcp` の方は使わない。ログインの案内の場所がずれるため）。
  出てこない時は、Google Cloud コンソール → Cloud Run → `navmcp` の URL。
- 動いているかの確認：ブラウザで `https://navmcp-…-an.a.run.app/` を開くと「NAVIGATOR カレンダーの接続です」と出る。

## 馬越さんがやること（Claude に追加）

1. claude.ai → 設定 → コネクタ（https://claude.ai/customize/connectors）→「カスタムコネクタを追加」
2. URL に `https://navmcp-…-an.a.run.app/mcp` を入れて追加 →「接続」
3. NAVIGATOR のログイン画面が開くので、いつものメールとパスワード →「ログインして許可する」

道具を足した時（2026-12 に ToDo を足した）は、デプロイし直すだけで使える。Claude 側で道具が増えない時は、コネクタの画面で接続し直す。

## 止めたい時

- すぐ止める：Firebase コンソール → Firestore → `mcpAuth` の中を消す（Claude は次からログインし直しになる）
- ずっと止める：`ALLOWED` から外してデプロイ、または `firebase functions:delete navMcp --region asia-northeast1`

## 費用

- Firestore：1回の問い合わせで、合い言葉の確認1件＋その期間の予定の数（数十件）。1日に何十回使っても無料枠（1日5万件）に届かない。
- Cloud Functions：呼び出しは無料枠（月200万回）の中。使っていない時は0台（費用なし）。

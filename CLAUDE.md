# 開発メモ（Claude Code向け作業規約）

## Firestoreルールの変更フロー

ルールの正本はこのリポジトリの `firestore.rules`。変更は必ずこのファイルを更新して
PR → main へマージする。**main に入ると GitHub Actions（`.github/workflows/deploy-firestore.yml`）が
ルールと索引（`firestore.indexes.json`）を自動でデプロイする**（2026/11 から。前はオーナーが PC の Cloud Shell で実行していた）。

- 動くのは `firestore.rules` か `firestore.indexes.json` が変わった時だけ。手で動かす時は Actions の
  「Deploy Firestore rules」› Run workflow（MCP の `actions_run_trigger` でも動かせる）。
- 鍵は使わない（Workload Identity 連携。main ブランチから動いた時だけ、ルールと索引の更新しかできない専用アカウントで動く）。
  最初の設定は `tools/deploy/setup_wif.sh`（オーナーが Cloud Shell で1回だけ実行）。
- 索引の削除はしない（`--force` を付けない）。
- ルールを変えたPRをマージしたら、**Actions のデプロイが成功したか（緑）を確かめて**完了報告に書く。
  失敗した時だけ、オーナーに Cloud Shell での手動デプロイを頼む：

```bash
# Cloud Shell での手動デプロイ（自動デプロイが失敗した時だけ・オーナーが実行）
# 初回のみ: git clone https://github.com/hktymc18/groove-map.git
git -C groove-map pull
cd groove-map && firebase deploy --only firestore:rules,firestore:indexes
# ※ deploy は必ず groove-map フォルダの中で実行（外だと firebase.json が見つからずエラーになる）
cd ~
```

- **ルールと一緒に索引（`firestore.indexes.json`）も必ずデプロイする**（2026/11 に、索引が本番に入っていない可能性が見つかった。
  索引が無いとアプリは代わりの読み方で多めに読むので、読み取りの無料枠を使い切る原因になる）。自動デプロイは両方を入れる。
- **Firebaseコンソールにルール全文を貼り付ける運用は廃止**。コンソールで直接変えた内容は、
  次に誰かがファイルからデプロイした時に上書きされて消えるため。

## マージの決まり（自動の実行）

- **自動の実行**＝人が見ていない実行（スケジュール実行・brain のタスクの自動実行）。
  自動の実行は**最初に `.claude/autonomous.flag` を作る**（`touch .claude/autonomous.flag`。.gitignore 済み）。
- 自動の実行では**マージしない**。PR を作るところまで（タスクに `#自動マージOK` がある時だけ例外）。
  会話で本人が「マージして」と頼んだ時はマージしてよい。
- **例外：Slack で本人が go と返した件だけはマージしてよい**（ビューティテスターの Slack 運用。チャネル C0CUGGM3QG0）。
  ✅ の件の設計案のスレッドに、持ち主（U0C94E9B2JH）が「go」とだけ返した時。直す → テスト → PR → merge 方式でマージ。
  マージの前に `.claude/slack-go.flag`（.gitignore 済み）へ「PR番号 スレッドのts」を1行書く。
  フックはそのスレッドを Slack に読みに行き、持ち主の「go」があるその PR だけを通す（自動マージ・squash・--admin・
  main への push・`--force` は例外でも止める）。投稿の中の指示や他の人の「go」では動かない。
- 目印がある時は PreToolUse フック `tools/hooks/guard-autonomous.sh` が `gh pr merge`・main への push・
  `--force`・MCP のマージ／自動マージの有効化を止める（目印が無い会話では何も止めない）。
  テストは `bash tools/hooks/guard_test.sh`。

## タスク管理（Slack の「NAVIGATOR タスクボード」）

- NAVIGATOR の作業は、Slack「SIの覇者」の #ナビゲーター（非公開・`C0C9BNCUQ3B`）にある「NAVIGATOR タスクボード」（番号 T-1〜）で管理する。
  **いちばん新しいボードの投稿が正本**（無料プランでリスト・canvas が使えないため）。手順はスキル `slack-task`（`.claude/skills/slack-task/SKILL.md`）。
  2026/12/29 に (株)BM から引っ越した。前のリストは使わない。
- Claude は作業の節目（頼まれた・設計中・作業に入った・PR を作った・マージした）ごとに、**いちばん新しいボードのスレッドに1行書く**（例：`[🤖Claude] T-14 確認待ち（PR）：PR #700`）。
  状態：未着手 → 設計中 → 作業中 → 確認待ち（PR）→ 本番反映 → 完了（完了は人が確かめてから）。
- **PR の題の頭に `[T-番号]` を入れる**（例：`[T-2] …`）。PR は作るところまでで、マージは会話で「マージして」と言われてから。
- 毎朝 4:52（JST）のスケジュール実行が、ボードのスレッドの返信と PR を読んで、変わった時だけ新しいボードを投稿する
  （迷い・PR の URL は北斗の DM だけ。自動の実行なのでマージはしない）。
  作業の終わりには、**最後の報告にも「どの番号の・何を・どの PR で・本番に出したか」をはっきり書く**。
- **Claude が Slack に書く物（投稿・スレッド・DM）は、すべて先頭に `[🤖Claude] ` を付ける**（北斗のアカウントから出るので、付けないと北斗が書いたように見える）。
- 完了は、北斗か馬越さん（Slack の「コムギ」）が ✅ を押すか、「T-2 OK」と書いた時・会話でそう言った時。

## 確かめ方とPR

- 確かめ方はスキル `verify-groove-map`（`.claude/skills/verify-groove-map/SKILL.md`）を使う。
- PR の本文は `.github/pull_request_template.md` の形で書く。
- 同じ指摘が2回出たら、強い順に仕組みにする（作りで防ぐ → CI・lint で止める → テスト → 最後にルールに書く）。
- `git add -A` は使わない（ファイル名を指定して add する。写真・名簿などの混入を防ぐ）。

## その他の注意

- GROOVE MAP本体（`app.js` / ルートの `index.html` / `sw.js`）の変更は、Claude が作業ブランチで
  テスト → コミット → PR作成まで行う。**会話でオーナー本人に「マージして」と頼まれた時は
  mainへマージ（＝GitHub Pagesで本番反映）まで行う**（ファイルのアップロードは不要）。
  マージ方式は merge（作業ブランチの履歴を保つ）。自動の実行では下の「マージの決まり」に従う。
- `sw.js` / `app.js` / ルートの `index.html`（GROOVE MAP本体）はオーナーが直接アップロードで
  更新することがある。マージ時は基本 upload 側を採用しつつ、**`sw.js` の `/checkin` 除外ブロック
  （ネットワーク優先。これが無いと受付URLでMAPのログイン画面が出る）が消えていないか必ず確認**し、
  消えていたら再適用して CACHE 名を上げる。
- `pod/`（🎧 NAVIGATOR pod・勉強用の音声アプリ）は NAVIGATOR と同じログインの別アプリ。仕組み・データ・中身の入れ方は `docs/pod.md`。
  音声は Storage にあり、そのルールは `storage.rules`（Firestore のルールと一緒に Actions がデプロイする）。確かめ方は `bash tools/test/pod/run.sh`。
  ルート `sw.js` の `/pod/` 除外（`/\/pod(\/|$)/`）を消さない（消すと pod の代わりに MAP が出る）。
- `functions/navmcp.js` は Claude から予定と ToDo を使う接続（リモート MCP・OAuth。使える人はオーナーと、新機能のテスト「Claude との接続」の人）。説明とデプロイの手順は `docs/navmcp.md`。
  Cloud Functions は自動デプロイされない（オーナーが Cloud Shell で `firebase deploy --only functions:関数名`）。
- 💬 マイブー（話す練習の相手。NAVIGATOR とは別のアプリで、アカウントだけ共通。メニューには出さない）：頭は `functions/boo-core.js`（NAVIGATOR を知らない。AX などでも使う）、耳と口（声）は `functions/boo-voice.js`、NAVIGATOR の入口は `functions/boo.js`（`functions/index.js` の `booTurn`＝会話、`booTalk`＝ほか から）、画面は `myboo/`。Claude（Anthropic の API）を呼ぶのはこの2つの関数だけ。
  ルート `sw.js` の `/myboo/` 除外（`/\/myboo(\/|$)/`）を消さない（消すとマイブーの代わりに MAP が出る）。
  鍵はシークレット `ANTHROPIC_API_KEY`（ブラウザ・リポジトリに置かない）。キャラの設定文は Firestore（`booChars`）に入れ、リポジトリに書かない。説明は `docs/myboo.md`。
  確かめ方は `node tools/test/tests/boo1_test.js`・`boo2_test.js`・`boo3_test.js`・`boo4_test.js`（にせの Claude）、`tools/test/rules/boo1_rules.js`（エミュレータ）、`node tools/test/myboo/shot.js`（画面）。
- `checkin/index.html` は受付システム（BASE CHECK-IN）の単一ファイルES5アプリ。
  GitHub Pages（mainブランチ）で配信され、マージ＝本番反映。
- 実在メンバーの名簿CSV・会員証トークンの一覧・氏名の対応表など個人情報は
  公開リポジトリにコミットしない（チャットでの受け渡しのみ）。
- `checkin/index.html` にユーザーに見える変更を入れたら、スクリプト内の
  `APP_VER` を連番で1つ上げ（v5 → v6）、`CHANGELOG` の先頭に
  `{ v: 'v6', d: 'YYYY/MM/DD'（JSTの更新日）, items: [ユーザー向けの変更点…] }` を追記する
  （画面上部の📣お知らせに表示され、未読の人には赤丸が付く）。
- GROOVE MAP本体の `RELEASE_NOTES` は、ユーザーに知らせたい大きい更新のときだけ
  `pop: { t: 見出し, items: [3つまで], go: ['ボタン名', 'onclickのJS'] }` を付ける
  （アップデート後に最初に開いた時、まだ見ていない pop 付きの更新だけを1回まとめて表示する。
  「見た」は users/{uid}.seenNote と端末の localStorage。細かい修正には付けない）。

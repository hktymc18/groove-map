# 🎧 NAVIGATOR pod（勉強用の音声アプリ）

ナギとユイの勉強用の音声だけを聞くアプリ。2026/12 に馬越さんの依頼で作った（KomugiPicks の再生の作りを流用）。

- URL：`https://hktymc18.github.io/groove-map/pod/`（GitHub Pages。main にマージ＝本番）
- 中身：`pod/index.html`（画面と見た目）・`pod/pod.js`（動き）・アイコン・`pod/manifest.webmanifest`
- ログイン：NAVIGATOR と同じ（Firebase プロジェクト hotlist-21865 のメールアドレスとパスワード）
- NAVIGATOR の `sw.js` は `/pod/` に手を出さない（v950。出すと pod の代わりに MAP が出る）

## 決まり（依頼の内容）

| 項目 | 決まり | どこで守っているか |
|---|---|---|
| 聞ける人 | オーナーと、管理の「聞ける人」で入れた人（`podAccess/{uid}`）。最初は拓郎さん・ロープレのメンバー数人 → そのあとルビー以上 | firestore.rules・storage.rules |
| 退会した人 | 自動で聞けない（`users.status=='disabled'`。名簿で無効の人も） | firestore.rules・storage.rules |
| 1回目 | 早送り・スキップ・速さの変更ができない（巻き戻し・一時停止はOK） | アプリ（端末の中）|
| 聞き終わり | 一番先まで聞いた所が9割を超えたら（`podProg.heardAt`） | アプリ |
| 2回目から | 早送り・速さの変更ができる | アプリ |
| 確認テスト | 5問・3択。問題と選択肢の順番は毎回シャッフル。間違えたら点数だけ。何回でも | アプリ |
| 合格 | 5問全部正解（`podProg.passedAt`）→ 同じシリーズの次の回が開く。第1回は最初から開いている | firestore.rules（正解と照らす） |
| ダウンロード | なし（アプリの中で聞くだけ） | — |

- 正解（`podKeys`）は会員が読めない。アプリは答えを送り、点数は「ルールが正解と照らして合っている時だけ書ける」ので、5点から順に書いてみて通った点が点数になる（Cloud Functions を増やさないため）。
- 1回目の早送りの禁止は端末の中で守っている（詳しい人がブラウザの道具を使えば外せる）。合格はルールで守っているので、ずるはできない。

## データ（Firestore）

| 場所 | 中身 | 読める | 書ける |
|---|---|---|---|
| `podAccess/{uid}` | 聞ける人の印（name, mgr＝運ぶ人, by, at） | 本人・運ぶ人 | 運ぶ人（mgr の付け外しはオーナーだけ） |
| `podSeries/{sid}` | シリーズ（title, order） | 聞ける人 | 運ぶ人 |
| `podEps/{sid}-{回3桁}` | 回（sid, no, title＝完成名, prev＝前の回, path＝音声の場所, dur, pub＝公開, qs＝問題と選択肢） | 聞ける人（会員は pub だけ読む） | 運ぶ人 |
| `podKeys/{eid}` | 正解（a＝問題ごとの正解の番号 0〜2） | 運ぶ人 | 運ぶ人 |
| `podProg/{uid}_{eid}` | 記録（pos, far＝一番先まで聞いた秒, dur, heardAt, passedAt, tries, score, ans, at） | 本人・運ぶ人 | 本人（ルールの決まりの中で）。消せない |

- 音声は Storage の `pod/{eid}-{乱数}.m4a`。読めるのは聞ける人（退会していない）。入れられるのは運ぶ人。
- **リーダー用の「誰がどこまで聞いたか」**：`podProg` を uid・sid で集めれば出せる（管理の「記録」が下書き）。リーダーに見せる時は、firestore.rules の `podProg` の read を広げる。

## 中身の入れ方（運ぶ人：オーナー・mgr の人）

右上の ⚙ → 管理。

1. **問題のCSV**（回と問題を作る）：「回と問題」› 問題のCSVを取り込む。列は「シリーズ、回、完成名、問題番号、問題、選択肢1〜3、正解の番号（1〜3）」。Excel の CSV（Shift_JIS）でも UTF-8 でもよい。下見でおかしい行が出たら直して選び直す。同じシリーズ・同じ回はあとから上書きできる（音声と公開はそのまま）。
2. **音声**：「音声をまとめて入れる」で m4a を何本でも選ぶ。ファイル名が「完成名」と同じなら自動で合わせる（違う物は回を選ぶ）。入れた回は公開になる。1本ずつなら、回の行の「入れる／差し替え」。
3. **公開**：回の行のスイッチで、公開・非公開を切り替えられる（音声を先に入れて、決まった曜日に公開する時など）。
4. **聞ける人**：「聞ける人」で名前を探してスイッチを入れる。オーナーは「運ぶ人」も付けられる。

毎週の追加：CSV に新しい回の行だけ（または全部）を入れて取り込む → 音声を入れる。前の回（prev）は自動で付け直す。

## 最初の1回だけの設定（オーナー）

1. Firebase コンソールで Storage を使える状態にする（まだなら。場所は us-central1＝無料枠のあるアメリカ。2026/12 に馬越さんが us-central1 で作成済み）
2. Cloud Shell で `bash ~/groove-map/tools/deploy/setup_pod_storage.sh`（Storage のルールが Firestore を読むための権限）
3. このあと main に `storage.rules` が入ると、Actions「Deploy Firestore rules」が Firestore と Storage のルールをデプロイする

## 確かめ方

```bash
bash tools/test/pod/run.sh          # Storage のルール＋通しのテスト（エミュレータと Chromium。架空のデータ・架空の音声）
# Firestore のルールだけ： java -jar ~/.cache/firebase/emulators/cloud-firestore-emulator-*.jar --port 8089 & → NODE_PATH=… node tools/test/rules/pod1_rules.js
```

- 画面写真は `tools/test/out/pod/*.png`。
- iPhone のホーム画面アプリでのバックグラウンド再生・ロック画面の操作は、実機で確かめる（KomugiPicks と同じ作り）。

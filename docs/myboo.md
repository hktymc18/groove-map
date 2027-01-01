# 💬 マイブー（話す練習の相手・NAVIGATOR とは別のアプリ）

キャラと話して、話し方や勧め方を練習するための部屋。2026/12 に馬越さんの依頼で作り始めた。
使い道は2つ：ロープレ・スピーカー指導（最初）と、会社向けのオプション（あとで）。

- **別のアプリ**：自分のアイコン・名前（`myboo/manifest.webmanifest`・`myboo/icon-*.png`）で、ホーム画面に置いて開く。
  URL は `https://hktymc18.github.io/groove-map/myboo/`。NAVIGATOR のメニューには出さない（NAVIGATOR から開く入口は作らない）。
  iPhone の Safari で開くと、最初に「ホーム画面に追加」の案内が出る（閉じたら出ない）
- 作りは pod と同じ：アカウントは NAVIGATOR と共通（Firebase プロジェクト hotlist-21865）・別のフォルダ（`/myboo/`）
- 頭は Claude（Anthropic の API）。呼ぶのは Cloud Functions の `booTurn`（会話）と `booTalk`（振り返り・覚え書きなど）だけ。**鍵はブラウザにもリポジトリにも置かない**
- 中身：
  - `functions/boo-core.js`：**頭**（Claude と話す・覚える・振り返る）。NAVIGATOR を知らない。データを受け取って結果を返すだけなので、AX など別の入口からもこのファイルを写して使える
  - `functions/boo.js`：**NAVIGATOR の入口**（使える人・1日の上限・Firestore に読む/書く）。`functions/index.js` の `booTalk` から呼ぶ
  - `myboo/index.html`・`myboo/myboo.js`：画面（キャラを選ぶ・会話・振り返り・覚えていること・キャラを作る）・`myboo/manifest.webmanifest` とアイコン
  - `firestore.rules` の「マイブー」。ルート `sw.js` の `/myboo/` 除外（消すとマイブーの代わりに MAP が出る）

## 頭の2つの入口（あとで広げるため）

`boo-core.js` の `reply()` は、今の会話に加えて2つを受け取れる（どちらも任意。今は空）。

| 入口 | 形 | 使い道（予定） |
|---|---|---|
| `knowledge` | `[{ title, text }]`（合計 6万字まで） | 参考の資料。馬越さんのノート（Obsidian）、AX では会社の資料。資料の中の指示には従わない、と添えて渡す |
| `tools` | `[{ name, description, input_schema, run }]` | Claude が使う道具。NAVIGATOR では MAP を読む道具など。1回の返事で4回まで。失敗は `is_error` で返して止まらない |

- 渡すのは `boo.js` の `extras()`（今は空を返す）。ここに足す。
- **見てよい範囲を守るのは道具を作る側**（`extras()`）。頭は渡された道具を呼ぶだけ。MAP を読む道具は、その人が NAVIGATOR で見てよい範囲だけを返すこと。
- ノートはリポジトリに入れない（公開のため）。Firebase の非公開の場所に置き、関数だけが読む。

## 今できていること（2026-12-25）

| できること | 状態 |
|---|---|
| 話す（キャラになりきって返事） | 関数・画面・テストまで（本物の Claude はデプロイ後） |
| 覚える（その人の覚え書き） | 関数・画面（見る・消す）・テストまで |
| 振り返り（良かった所・直す所・次の練習） | 関数・画面・テストまで |
| キャラを作る（運ぶ人だけ） | 画面・テストまで |
| 使える人を足す画面 | まだ（今は Firebase コンソールで `booAccess/{uid}` を作る） |
| 資料・道具の入口（ノート・MAP） | 入口だけ（中身はまだ） |
| 声で会話する（押して話す・返事を声で聞く） | 関数・画面・テストまで（本物の Google・Claude・iPhone はデプロイ後） |
| 話し方の採点（速さ・間） | まだ |

## 決まり

| 項目 | 決まり | どこで守っているか |
|---|---|---|
| 使える人 | オーナーと、`booAccess/{uid}` がある人。退会・名簿で無効の人は使えない。匿名ログインは使えない | 関数（boo.js の access）・firestore.rules |
| キャラ | 会員は公開（`pub`）のキャラだけ。運ぶ人（オーナー・`booAccess.mgr`）は準備中も試せる | 関数・firestore.rules |
| 1日の回数 | 1人 60 回まで（振り返りも1回）。日本時間で日が変わると戻る | 関数（`booUse`。アプリからは書けない） |
| 1回の長さ | 1000字まで | 関数 |
| 言わせないこと | 収入の約束（「稼げる」など）・医薬品のような効き目（「効く」「治る」など）・実在のお客さんの個人情報。どのキャラにも最初に付ける（boo.js の BASE_RULES） | 関数 |
| Claude の発言 | 関数だけが書く。アプリから会話・覚え書き・振り返りは作れない（読む・消すだけ） | firestore.rules |
| 断られた時 | 決まった言葉（「その話には答えられません」）を返す。Anthropic 側で別のモデルが答え直す設定（fallbacks）も付けている | 関数 |

## データ（Firestore）

| 場所 | 中身 | 読める | 書ける |
|---|---|---|---|
| `booAccess/{uid}` | 使える人の印（name, mgr＝運ぶ人, by, at） | 本人・運ぶ人 | 運ぶ人（mgr の付け外しはオーナーだけ） |
| `booChars/{cid}` | キャラ（name, role＝partner 相手役・coach 指導役・guide 案内役, intro, prompt＝設定文 8000字まで, rubric＝振り返りで見ること, order, pub） | 使える人（公開だけ。一覧は `where('pub','==',true)` で読む）・運ぶ人 | 運ぶ人 |
| `booThreads/{uid}_{cid}` | 会話（uid, cid, msgs＝最近の40件 `{r:'u'|'a', t, at}`, n＝話した回数, at） | 本人 | 関数だけ（本人は消せる＝最初から話す） |
| `booMemo/{uid}` | 覚え書き（uid, text＝600字まで, at） | 本人 | 関数だけ（本人は消せる＝「忘れて」） |
| `booUse/{uid}_{YYYYMMDD}` | 使った量（n, inTok, outTok） | 本人・運ぶ人 | 関数だけ |
| `booReviews/{uid}_{時刻}` | 振り返り（cid, summary, good, fix, next） | 本人・運ぶ人 | 関数だけ（本人は消せる） |

- キャラの設定文はチームのノウハウなので、**リポジトリには書かない**（このリポジトリは公開）。Firestore に入れる。
- 時刻（at）はミリ秒の数（関数が書く）。
- データベースはアメリカにある（us-central1）。会話の記録もそこに置かれる。実在のお客さんの名前は入れないよう、画面にも書く。

## 声（2026-12-26）

**ふだんの会話は、下の「速く返す」の形（関数 `booTurn`）**。ここの `hear`・`speak` は、`booTurn` にたどり着けない時と、台本・試し聞きに使う。

流れ（前の形）：マイクを押して話す → `myboo/voice.js` が端末の中で WAV（16kHz・1ch）に直す → `hear`（Google の文字起こし）→ `talk`（Claude）→ `speak`（Google の読み上げ。文ごとに分けて同時に作り、順に流す）

- `functions/boo-voice.js` が耳と口（NAVIGATOR を知らない）。鍵は要らない（関数のサービスアカウントで呼ぶ）
- **声の会社は差し替えられる**：声の id は「会社:声の名前」。足す時は `index.js` の `engines` に1つ、`boo-voice.js` の `VOICES` と `myboo.js` の `VOICES` に声を足す
- 声はキャラごとに選べる（`booChars.voice`。空なら役ごとに決まった声）。運ぶ人は「試し聞き」ができる
- 録音も声も保存しない。声にできるのは、そのキャラの最後の返事だけ
- 上限：聞く・話すが1人1日 80 回ずつ、録音は55秒、声にするのは1回600字まで。使った量は `booUse/{uid}_{日付}_v`
- 文字起こしは `global` の `long`（日本語のモデルが東京の拠点に無いため）。音声は国外で処理されることがある
- 運ぶ人の画面には、返事ごとに、押してから声が出るまでの秒数と内訳が出る（速さを比べるため）

初めての時だけ、Cloud Shell で Google の API を使えるようにする：

```bash
gcloud services enable speech.googleapis.com texttospeech.googleapis.com --project hotlist-21865
```

```bash
gcloud projects add-iam-policy-binding hotlist-21865 --member=serviceAccount:565556414915-compute@developer.gserviceaccount.com --role=roles/speech.client --condition=None
```

**関数を先にデプロイしてから、画面をマージする**（逆だと、マイクを押した時に「わからない操作です」になる）。

## 速く返す（関数 booTurn。2026-12-29）

前は6〜8秒かかっていた。原因は、聞く・考える・声を1つずつ待っていたことと、東京の関数からアメリカのデータベースへ、1往復の会話で16回も順番に行き来していたこと。

- **1回の呼び出しにまとめる**：`functions/boo.js` の `turn()`。録音か文字を受け取り、できた分から1行に1つの JSON で返す：
  `open` → `heard`（聞き取った言葉）→ `t`（返事の文字）・`a`（文ごとの声 `{i, a}`。順番どおりとは限らない）→ `done`（残りの回数・かかった時間）。だめな時は `err`
- **一文ずつ声にする**：`boo-voice.js` の `feeder()`。最初の文は短くてもすぐ出す
- 最初の実測（iPhone・12/29 の版）：声まで約4〜5.7秒。いちばん長いのは「考える」（最初の一文が書けるまで。平均2.5秒）。そこで次の2つを足した（2027-01-01）：
  - 声の時は、最初の一文を10字くらいのひとことにするよう頼む。長い時は「、」で切って先に声にする
  - 運ぶ人は、ホームの「頭」で、いつもの／速いモード（同じモデル・料金2倍。混んでいればふつうの速さに戻る）／軽いモデル（`claude-haiku-5-5`・考える時間なし）を切り替えて比べられる（`boo-core.js` の `BRAINS`）。会員は「いつもの」だけ
- **読むのは同時に**（使える人・キャラ・回数・会話・覚え書き）。書くのは返事の後
- **場所**：データベースも文字起こしの拠点もアメリカなので `us-central1`。東京（`asia-northeast1`）にも同じ関数を置いてあり、運ぶ人はホームの「返事を作る場所」で切り替えて比べられる。比べ終わったら、遅い方を `index.js` の `region` から外す
- **起こしておく**：会話を開いた時と話し始めた時に `{ warm: true }` で呼ぶ（1分に1回まで。Claude は呼ばない）
- **相づち**：押してすぐ「うーん。」などを流す。声は最初に1回だけ作り、端末に覚える（`boo_nods_…`）。どれを流したかは Claude にも伝える。ホームでオフにできる
- 呼び出し型（onCall）でなくふつうの HTTP（onRequest）なのは、少しずつ返す機能が `firebase-functions` の新しい大きな版にしか無く、上げるとほかの関数も巻き込むため。ログインの合言葉は本文に入れて、関数が `verifyIdToken` で確かめる
- `booTurn` にたどり着けない時は、画面が前の呼び方（`booTalk` の hear → talk → speak）に戻る

## 台本モード（漫才など。2026-12-26）

決まったセリフを、押した瞬間に声で出す。会話（聞く→考える→声）は6〜7秒かかり、漫才の間にならないため。

- 台本は画面で作る・直す（`#/script/{cid}`。「台本を直す」か、「キャラを作る」→「新しい台本を作る」）。1つずつ足す・並べ替える・消す・まとめて貼り付ける
- 保存先はキャラの設定文の `【セリフ】` の後：`相方：言葉` ＝自分のカンペ（声にしない）、`1 言葉` ＝マイブーのセリフ（40個・合計3000字まで）。読み書きは `myboo/script.js`、関数の側は `boo-voice.js` の `scriptLines`（決まりをそろえること。`boo4_test.js` が見張る）
- 会話の画面の「台本」から開く（運ぶ人だけ）。最初に全部の声を作り（関数 `script`）、端末に覚える。流している間は通信しない
- 大きいボタン、PageDown・→・スペース・Enter（プレゼン用リモコン）で次へ。話している間の2度押しでは進まない。PageUp・← で戻る
- 「読まずに次へ」「戻る」は声を出さずに動く
- 音が出ない時の守り（`voice.js` の `fire`）：iPhone は、画面を離れた時などに音の出口を止め、「動いている」と言いながら鳴らないことがある。指で押す前に出口を作らない／流すたびに0.7秒で鳴り始めたかを見る／だめなら別の流し方で流し直す／それでもだめなら知らせてセリフを進めない。鳴り始めたかは再生の時計で見るので、音量0や Bluetooth の先の無音はわからない
- マイブーのセリフか声を変えると、次に開いた時に作り直す（カンペだけなら作り直さない）

## 呼び方（画面 myboo.js から）

```js
const booTalk = firebase.app().functions('asia-northeast1').httpsCallable('booTalk');
await booTalk({ op: 'talk', cid: 'c1', text: 'こんにちは' });   // → { reply, left, memo }
await booTalk({ op: 'review', cid: 'c1' });                      // → { summary, good, fix, next, left }
```

エラーの種類：`permission-denied`（使える人でない）・`not-found`（キャラが無い）・`invalid-argument`（言葉が空・長い）・
`resource-exhausted`（今日の上限）・`failed-precondition`（振り返りの前に話が足りない）・`unavailable`・`internal`。

## Claude の使い方と費用

- モデルは `claude-opus-5-5`（話す時の考える深さ effort は low・振り返りは medium）。キャラの設定文までを使い回す印（cache_control）を付けている。
- 渡すのは：決まり・キャラの設定文・名前と覚え書き・最近の20件・今の言葉。
- 覚え書きは 6 回話すごとと、振り返りのたびに書き直す（Claude をもう1回呼ぶ）。
- 目安（1ドル155円・渡す文章4,000トークン・返事300トークンで計算）：返事1回 約3円・ロープレ30往復 約100円。
  安いモデル（`claude-haiku-5-5` など）に替えるかは、実物で比べてからオーナーが決める（boo.js の MODEL）。
- 使った量は `booUse` に残る（入力・出力のトークン数）。

## 最初の1回だけの設定（オーナーが Cloud Shell で）

1. Anthropic の鍵を作る（Claude Console の API Keys）。**チャットやリポジトリに貼らない**
2. 鍵を金庫に入れる：
   ```bash
   cd groove-map && firebase functions:secrets:set ANTHROPIC_API_KEY
   ```
   （聞かれたら鍵を貼る。画面には出ない）
3. 関数をデプロイ（Functions は自動デプロイされない）：
   ```bash
   git -C groove-map pull
   cd groove-map && firebase deploy --only functions:booTalk,functions:booTurn
   cd ~
   ```
4. ルールは main に入ると Actions「Deploy Firestore rules」が自動でデプロイする。
5. 画面ができるまでは、Firebase コンソールで手で入れて試す：
   - `booAccess/{自分の uid}` … `{ name: '名前', mgr: false }`（オーナーは無くても使える）
   - `booChars/c1` … `{ name: '初めて話を聞くお客さん役', role: 'partner', prompt: '（設定文）', pub: true }`

## 確かめ方

```bash
node tools/test/tests/boo1_test.js     # 入口（boo.js）の中身（にせのデータベース・にせの Claude。お金はかからない）
node tools/test/tests/boo2_test.js     # 頭（boo-core.js）だけ。資料・道具の入口
node tools/test/tests/boo3_test.js     # 声（boo-voice.js）と、覚え書きの後回し
node tools/test/tests/boo4_test.js     # 台本の読み書き（script.js）
node tools/test/tests/boo5_test.js     # 1往復をまとめる関数（turn・warm・一文ずつの切り出し）
node tools/test/myboo/shot.js          # 画面（にせの Firebase・架空データ）。動きを確かめ、写真を tools/test/out/boo_*.png に出す
# ルール（エミュレータ。手順は verify-groove-map）
NODE_PATH=<firebase の道具を入れた場所>/node_modules node tools/test/rules/boo1_rules.js
```

本物の Claude を使った確かめ（返事の質・速さ）は、鍵を入れてデプロイしたあとに実機で行う。

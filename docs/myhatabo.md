# 💬 マイハタボ（NAVIGATOR の中の、話す練習の相手）

キャラと話して、話し方や勧め方を練習するための部屋。2026/12 に馬越さんの依頼で作り始めた。
使い道は2つ：ロープレ・スピーカー指導（最初）と、会社向けのオプション（あとで）。

- 作りは pod と同じ：NAVIGATOR と同じログイン（Firebase プロジェクト hotlist-21865）・別のフォルダ（`/myhatabo/`・画面は次の PR）
- 頭は Claude（Anthropic の API）。呼ぶのは Cloud Functions の `hatTalk` だけ。**鍵はブラウザにもリポジトリにも置かない**
- 中身：`functions/hat.js`（話す・覚える・振り返る）・`functions/index.js` の `hatTalk`（入口）・`firestore.rules` の「マイハタボ」

## 今できていること（2026-12-17）

| できること | 状態 |
|---|---|
| 話す（キャラになりきって返事） | 関数とテストまで。画面はまだ |
| 覚える（その人の覚え書き） | 関数とテストまで |
| 振り返り（良かった所・直す所・次の練習） | 関数とテストまで |
| 画面（会話・キャラ選び・覚え書きを見る/消す・管理） | 次の PR |
| 声（スピーチを録って採点） | まだ（3週目以降） |

## 決まり

| 項目 | 決まり | どこで守っているか |
|---|---|---|
| 使える人 | オーナーと、`hatAccess/{uid}` がある人。退会・名簿で無効の人は使えない。匿名ログインは使えない | 関数（hat.js の access）・firestore.rules |
| キャラ | 会員は公開（`pub`）のキャラだけ。運ぶ人（オーナー・`hatAccess.mgr`）は準備中も試せる | 関数・firestore.rules |
| 1日の回数 | 1人 60 回まで（振り返りも1回）。日本時間で日が変わると戻る | 関数（`hatUse`。アプリからは書けない） |
| 1回の長さ | 1000字まで | 関数 |
| 言わせないこと | 収入の約束（「稼げる」など）・医薬品のような効き目（「効く」「治る」など）・実在のお客さんの個人情報。どのキャラにも最初に付ける（hat.js の BASE_RULES） | 関数 |
| Claude の発言 | 関数だけが書く。アプリから会話・覚え書き・振り返りは作れない（読む・消すだけ） | firestore.rules |
| 断られた時 | 決まった言葉（「その話には答えられません」）を返す。Anthropic 側で別のモデルが答え直す設定（fallbacks）も付けている | 関数 |

## データ（Firestore）

| 場所 | 中身 | 読める | 書ける |
|---|---|---|---|
| `hatAccess/{uid}` | 使える人の印（name, mgr＝運ぶ人, by, at） | 本人・運ぶ人 | 運ぶ人（mgr の付け外しはオーナーだけ） |
| `hatChars/{cid}` | キャラ（name, role＝partner 相手役・coach 指導役・guide 案内役, intro, prompt＝設定文 8000字まで, rubric＝振り返りで見ること, order, pub） | 使える人（公開だけ。一覧は `where('pub','==',true)` で読む）・運ぶ人 | 運ぶ人 |
| `hatThreads/{uid}_{cid}` | 会話（uid, cid, msgs＝最近の40件 `{r:'u'|'a', t, at}`, n＝話した回数, at） | 本人 | 関数だけ（本人は消せる＝最初から話す） |
| `hatMemo/{uid}` | 覚え書き（uid, text＝600字まで, at） | 本人 | 関数だけ（本人は消せる＝「忘れて」） |
| `hatUse/{uid}_{YYYYMMDD}` | 使った量（n, inTok, outTok） | 本人・運ぶ人 | 関数だけ |
| `hatReviews/{uid}_{時刻}` | 振り返り（cid, summary, good, fix, next） | 本人・運ぶ人 | 関数だけ（本人は消せる） |

- キャラの設定文はチームのノウハウなので、**リポジトリには書かない**（このリポジトリは公開）。Firestore に入れる。
- 時刻（at）はミリ秒の数（関数が書く）。
- データベースはアメリカにある（us-central1）。会話の記録もそこに置かれる。実在のお客さんの名前は入れないよう、画面にも書く。

## 呼び方（アプリから・次の PR で使う）

```js
const hatTalk = firebase.app().functions('asia-northeast1').httpsCallable('hatTalk');
await hatTalk({ op: 'talk', cid: 'c1', text: 'こんにちは' });   // → { reply, left, memo }
await hatTalk({ op: 'review', cid: 'c1' });                      // → { summary, good, fix, next, left }
```

エラーの種類：`permission-denied`（使える人でない）・`not-found`（キャラが無い）・`invalid-argument`（言葉が空・長い）・
`resource-exhausted`（今日の上限）・`failed-precondition`（振り返りの前に話が足りない）・`unavailable`・`internal`。

## Claude の使い方と費用

- モデルは `claude-opus-5-5`（話す時の考える深さ effort は low・振り返りは medium）。キャラの設定文までを使い回す印（cache_control）を付けている。
- 渡すのは：決まり・キャラの設定文・名前と覚え書き・最近の20件・今の言葉。
- 覚え書きは 6 回話すごとと、振り返りのたびに書き直す（Claude をもう1回呼ぶ）。
- 目安（1ドル155円・渡す文章4,000トークン・返事300トークンで計算）：返事1回 約3円・ロープレ30往復 約100円。
  安いモデル（`claude-haiku-5-5` など）に替えるかは、実物で比べてからオーナーが決める（hat.js の MODEL）。
- 使った量は `hatUse` に残る（入力・出力のトークン数）。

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
   cd groove-map && firebase deploy --only functions:hatTalk
   cd ~
   ```
4. ルールは main に入ると Actions「Deploy Firestore rules」が自動でデプロイする。
5. 画面ができるまでは、Firebase コンソールで手で入れて試す：
   - `hatAccess/{自分の uid}` … `{ name: '名前', mgr: false }`（オーナーは無くても使える）
   - `hatChars/c1` … `{ name: '初めて話を聞くお客さん役', role: 'partner', prompt: '（設定文）', pub: true }`

## 確かめ方

```bash
node tools/test/tests/hat1_test.js     # 関数の中身（にせのデータベース・にせの Claude。お金はかからない）
# ルール（エミュレータ。手順は verify-groove-map）
NODE_PATH=<firebase の道具を入れた場所>/node_modules node tools/test/rules/hat1_rules.js
```

本物の Claude を使った確かめ（返事の質・速さ）は、鍵を入れてデプロイしたあとに実機で行う。

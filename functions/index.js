/**
 * GROOVE MAP - CAL-4 プッシュ通知の発射役
 * 5分ごとに notifQueue を見て、fireAt を過ぎた予約を対象ユーザーの全端末へ送信し、キューを削除する。
 * デプロイ: リポジトリ直下で `firebase deploy --only functions,firestore:indexes`
 *   （期限切れタスクの検索に複合インデックスが要る。firestore.indexes.json）
 */
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
// 📊 v886: Firestore 全体の回数のまとめ（overdueReminders の最後に動かす。新しい関数を作ると、作る時に呼び出しの権限の設定が要るため）
const usage = require('./usage');
// 🗑 v893: 削除したアカウントを完全に消す（オーナーの予約があるものだけ。overdueReminders の最後に動かす）
const purge = require('./purge');
// 🧹 受付 v168: 棚卸し（回答の反映は overdueReminders の最後・計算とお知らせは v170 から sendReminders の日曜11時台）
const inventory = require('./inventory');
// 📊 受付 v191: 稼働のお知らせ（「受付を終了」で置かれた kadouQueue を sendReminders の最初に処理する）
const kadou = require('./kadou');

admin.initializeApp();

// ユーザーの配信先トークン（古い・重複した登録は掃除）
async function getTokens(db, uid) {
  const toksSnap = await db.collection('users').doc(uid).collection('fcmTokens').get();
  return tokensFromDocs(toksSnap.docs);
}
// 読み込み済みのトークン文書から、送り先を選ぶ（45日以上更新のない登録・同じ端末の古い登録は掃除）
function tokensFromDocs(docs) {
  const tokens = [];
  const cutoff = new Date(Date.now() - 45 * 86400000).toISOString();
  const cand = [];
  docs.forEach((t) => {
    const dd = t.data() || {};
    const ts = dd.updatedAt || '';
    if (ts && ts < cutoff) { t.ref.delete().catch(() => {}); return; }
    cand.push({ ref: t.ref, id: t.id, ts, dev: dd.device || '' });
  });
  const newestByDev = {};
  cand.forEach((c) => {
    if (!c.dev) { tokens.push(c.id); return; }
    const cur = newestByDev[c.dev];
    if (!cur || c.ts > cur.ts) newestByDev[c.dev] = c;
  });
  Object.keys(newestByDev).forEach((dv) => tokens.push(newestByDev[dv].id));
  cand.forEach((c) => { if (c.dev && newestByDev[c.dev].id !== c.id) c.ref.delete().catch(() => {}); });
  return tokens;
}
// くり返し送るお知らせ（期限切れ・定時リマインダー・テスト）の tag に付ける、日本時間の YYYYMMDDHHmm。
//   tag が毎回同じだと、前の通知が残っている時に音もなく置きかわって「来ない」ように見えるため
function tagStamp(ms) { return new Date((ms == null ? Date.now() : ms) + 9 * 3600000).toISOString().slice(0, 16).replace(/[-T:]/g, ''); }
async function pushTo(db, uid, tokens, title, body, eventId, tag) {
  if (!tokens.length) return;
  const res = await admin.messaging().sendEachForMulticast({
    tokens,
    data: { title, body, eventId },
    webpush: {
      headers: { Urgency: 'high', TTL: '3600' },
      notification: {
        title, body,
        icon: 'https://hktymc18.github.io/groove-map/icon-192.png',
        badge: 'https://hktymc18.github.io/groove-map/icon-192.png',
        tag: tag || ('gm-' + (eventId || 'push')),
      },
      fcmOptions: { link: 'https://hktymc18.github.io/groove-map/' + (eventId ? '?ev=' + encodeURIComponent(eventId) : '') },
    },
  });
  console.log(`push "${title}" uid=${uid}: ok=${res.successCount} ng=${res.failureCount}`);
  res.responses.forEach((r, i) => {
    if (!r.success && r.error) {
      const code = String(r.error.code || r.error);
      if (code.includes('registration-token-not-registered') || code.includes('invalid-argument')) {
        db.collection('users').doc(uid).collection('fcmTokens').doc(tokens[i]).delete().catch(() => {});
      }
    }
  });
}

// v533: 期限切れタスクの強制リマインド（9・12・15・18・21時）
//  サーバーが全員の未完了タスクを直接見て送るので、アプリを開いていなくても・アプリ内で通知をオフにしていても届く。
//  期限切れが0件になれば送らない。（端末の設定で通知そのものを切っている場合は届かない）
exports.overdueReminders = onSchedule(
  { schedule: '0 9,12,15,18,21 * * *', region: 'asia-northeast1', timeZone: 'Asia/Tokyo', memory: '256MiB' },
  async () => {
    const db = admin.firestore();
    const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); // 日本時間の今日（YYYY-MM-DD）
    // v807: 読み取りを減らす。
    //   ① 全ユーザーを読むのをやめ、通知の登録（fcmTokens）がある人だけを対象に（トークンはまとめて1回で読む）
    //   ② その人の予定・タスクは「タスク・未完了・期限が今日より前」だけを読む（前は未完了の予定・タスクを全部読んでいた）
    //      ※複合インデックス（type・done・date）が要る。まだ作られていない時は今までの読み方に戻す
    //   ③ 無効にした人かどうかは、期限切れがあって送る時だけ確認する
    const tokSnap = await db.collectionGroup('fcmTokens').get();
    const tokByUid = {};
    tokSnap.docs.forEach((t) => {
      const u = t.ref.parent.parent;
      if (!u || !u.parent || u.parent.id !== 'users') return;
      (tokByUid[u.id] = tokByUid[u.id] || []).push(t);
    });
    let sent = 0, idxOk = 0, idxNg = 0;
    for (const uid of Object.keys(tokByUid)) {
      const tokens = tokensFromDocs(tokByUid[uid]);
      if (!tokens.length) continue;
      const evCol = db.collection('maps').doc(uid).collection('events');
      let snap;
      try { snap = await evCol.where('type', '==', 'task').where('done', '==', false).where('date', '<', today).get(); idxOk++; }
      catch (e0) {
        idxNg++;
        try { snap = await evCol.where('done', '==', false).get(); } catch (e) { console.log(`events read error uid=${uid}: ${e}`); continue; }
      }
      const od = [];
      snap.docs.forEach((d) => {
        const e = d.data() || {};
        if (e.type !== 'task' || e.deleted || !e.date || e.date >= today) return;
        // アプリの「自分のToDo」と同じ判定：メンバー専用のタスク（自分に表示しない）は除く
        const linked = (e.memberIds && e.memberIds.length) || e.memberId;
        if (linked && e.selfShow !== true) return;
        od.push(e);
      });
      if (!od.length) continue;
      try { const ud = (await db.collection('users').doc(uid).get()).data() || {}; if (ud.status === 'disabled') continue; } catch (eU) { continue; }
      od.sort((a, b) => (a.date < b.date ? -1 : (a.date > b.date ? 1 : 0)));
      const names = od.slice(0, 2).map((e) => String(e.title || '(無題)'));
      const body = names.join('、') + (od.length > 2 ? ` ほか${od.length - 2}件` : '') + '｜タップして一覧を開く';
      try { await pushTo(db, uid, tokens, `⚠️ 期限切れタスク ${od.length}件`, body, 'due-digest', 'gm-overdue-' + tagStamp()); sent++; } catch (e) { console.log(`overdue send error uid=${uid}: ${e}`); }
    }
    console.log(`overdueReminders: users=${Object.keys(tokByUid).length} sent=${sent} index=${idxOk}/${idxOk + idxNg}`);
    // 📊 v886: Firestore 全体の回数を appStats/usage にまとめる（1日5回・この関数の最後に。失敗しても通知には影響しない）
    try { await usage.run(admin); } catch (eU) { console.log('usageStats error: ' + eU); }
    // 🗑 v893: 「完全に消す」の予約があるアカウントを消す（1日5回）
    try { await purge.run(admin); } catch (eP) { console.log('purge error: ' + eP); }
    // 🧹 受付 v168: 棚卸し（研修・出席が14日・28日ない人を担当・UPルビーに聞く／回答を名簿に反映）
    try { await inventory.run(admin); } catch (eI) { console.log('inventory error: ' + eI); }
  }
);

exports.sendReminders = onSchedule(
  // v307: 通知遅延を最大1分程度に短縮していたが、v807で5分ごとに戻した（空でも1回ごとに読み取りが1回かかるため。1日1,440回→288回）
  { schedule: 'every 5 minutes', region: 'asia-northeast1', timeZone: 'Asia/Tokyo', memory: '256MiB' },
  async () => {
    // 🧹 受付 v170: 棚卸しの計算とお知らせ（毎週日曜11時台の最初の回だけ。ほかの時間は何も読まない）
    try { await inventory.weeklyTick(admin); } catch (eI) { console.log('inventory weekly error: ' + eI); }
    // 📊 受付 v191: 稼働のお知らせ（何も無い時は読み取り1回だけ）
    try { await kadou.tick(admin); } catch (eK) { console.log('kadou error: ' + eK); }
    const db = admin.firestore();
    const nowIso = new Date().toISOString();
    const snap = await db.collection('notifQueue').where('fireAt', '<=', nowIso).limit(300).get();
    if (snap.empty) return;
    console.log(`sendReminders: queue=${snap.size}`); // v332: 原因調査用ログ

    // ユーザーごとにまとめてトークンを1回だけ読む
    const byUid = {};
    snap.docs.forEach((d) => {
      const q = d.data() || {};
      if (!q.uid) { d.ref.delete().catch(() => {}); return; }
      (byUid[q.uid] = byUid[q.uid] || []).push({ ref: d.ref, q });
    });

    for (const uid of Object.keys(byUid)) {
      let tokens = [];
      try {
        const toksSnap = await db.collection('users').doc(uid).collection('fcmTokens').get();
        // v375: 45日以上更新のない登録は配信せず削除（再インストール前の残骸による重複通知の対策。
        //        アプリを開くたびに updatedAt が更新されるため、現役の端末は消えない）
        const cutoff = new Date(Date.now() - 45 * 86400000).toISOString();
        const cand = [];
        toksSnap.docs.forEach((t) => {
          const dd = t.data() || {};
          const ts = dd.updatedAt || '';
          if (ts && ts < cutoff) {
            t.ref.delete().catch(() => {});
            console.log(`stale token pruned uid=${uid}`);
            return;
          }
          cand.push({ ref: t.ref, id: t.id, ts, dev: dd.device || '' });
        });
        // v382: 同じ端末ID(device)のトークンが複数残っている場合は最新の1件だけに送り、古い方は削除
        //       （端末IDを持たないレガシー登録はそのまま送る）
        const newestByDev = {};
        cand.forEach((c) => {
          if (!c.dev) { tokens.push(c.id); return; }
          const cur = newestByDev[c.dev];
          if (!cur || c.ts > cur.ts) newestByDev[c.dev] = c;
        });
        Object.keys(newestByDev).forEach((dv) => tokens.push(newestByDev[dv].id));
        cand.forEach((c) => {
          if (c.dev && newestByDev[c.dev].id !== c.id) {
            c.ref.delete().catch(() => {});
            console.log(`duplicate device token pruned uid=${uid}`);
          }
        });
      } catch (e) { console.log(`token read error uid=${uid}: ${e}`); }
      console.log(`uid=${uid} tokens=${tokens.length}`); // v332: トークン0ならこの端末が未登録

      for (const item of byUid[uid]) {
        if (tokens.length) {
          try {
            const title = String(item.q.title || 'GROOVE MAP');
            const body = String(item.q.body || '');
            const eventId = String(item.q.eventId || '');
            const res = await admin.messaging().sendEachForMulticast({
              tokens,
              data: { title, body, eventId },
              // v330: iOS(26)はデータのみのWebプッシュを表示しないため、notification付きで送る
              // （ロック画面・バナーにOSが直接表示。タップでリンクの ?ev= から該当予定を開く）
              webpush: {
                headers: { Urgency: 'high', TTL: '3600' },
                notification: {
                  title,
                  body,
                  icon: 'https://hktymc18.github.io/groove-map/icon-192.png',
                  badge: 'https://hktymc18.github.io/groove-map/icon-192.png',
                  tag: 'gm-' + (eventId && eventId !== 'due-digest' ? eventId : (eventId || 'push') + '-' + tagStamp()),
                },
                fcmOptions: { link: 'https://hktymc18.github.io/groove-map/' + (eventId ? '?ev=' + encodeURIComponent(eventId) : '') },
              },
            });
            console.log(`sent "${item.q.title}": ok=${res.successCount} ng=${res.failureCount}`); // v332
            // 失効トークンの掃除
            res.responses.forEach((r, i) => {
              if (!r.success && r.error) {
                const code = String(r.error.code || r.error);
                console.log(`token#${i} error=${code}`); // v332
                if (code.includes('registration-token-not-registered') || code.includes('invalid-argument')) {
                  db.collection('users').doc(uid).collection('fcmTokens').doc(tokens[i]).delete().catch(() => {});
                }
              }
            });
          } catch (e) { console.log(`send error: ${e}`); }
        }
        await item.ref.delete().catch(() => {});
      }
    }
  }
);

// 💜 NAVIGATOR Beauty（受付 v129）: ユーザー（お客さん）のスマホの通知。中身は beauty.js
//   毎日20時に1回だけ動く（来場のお礼＝今日来た人／前日のお知らせ＝明日のDAY／v172: 今日まだ＝今日まだチェックしていない人。1晩に1通まで）。
//   定時の実行（Cloud Scheduler）は3つまで無料なので、2つに分けずに1つにまとめている（今は overdueReminders・sendReminders と合わせて3つ）
//   デプロイ: firebase deploy --only functions:beautyDaily
const beauty = require('./beauty');
// 💬 受付v182: DAYスタッフへの相談（通知・数のまとめ）。中身は dm.js
const dm = require('./dm');
// 🧹 受付v216: お客さんの情報を消す（名簿から消した時・期限が来た時）。中身は gone.js
const gone = require('./gone');
exports.beautyDaily = onSchedule(
  { schedule: '0 20 * * *', region: 'asia-northeast1', timeZone: 'Asia/Tokyo', memory: '256MiB' },
  async () => {
    const db = admin.firestore(), m = admin.messaging(), now = Date.now(), sent = {};
    try { console.log('beauty thanks ' + JSON.stringify(await beauty.thanks(db, m, now, sent))); } catch (e) { console.log('beauty thanks error ' + e); }
    try { console.log('beauty dayEve ' + JSON.stringify(await beauty.dayEve(db, m, now, sent))); } catch (e) { console.log('beauty dayEve error ' + e); }
    try { console.log('beauty nudge ' + JSON.stringify(await beauty.nudge(db, m, now, sent))); } catch (e) { console.log('beauty nudge error ' + e); }
    try { console.log('beauty cleanup ' + JSON.stringify(await beauty.cleanup(db, now, admin.firestore.FieldValue.delete()))); } catch (e) { console.log('beauty cleanup error ' + e); }
    try { console.log('beauty expire ' + JSON.stringify(await gone.expire(db, now, admin.firestore.FieldValue.delete()))); } catch (e) { console.log('beauty expire error ' + e); }
    try { console.log('beauty dmStats ' + JSON.stringify(await dm.stats(db, now))); } catch (e) { console.log('beauty dmStats error ' + e); }
  }
);

// 💬 受付v182: 相談のメッセージが届いた時に、相手のスマホに知らせる（定時の実行ではないので、無料の3つの枠は使わない）
//   デプロイ: firebase deploy --only functions:beautyDmMsg（はじめての時は Eventarc の有効化を聞かれることがある）
const { onDocumentCreated, onDocumentDeleted } = require('firebase-functions/v2/firestore');
exports.beautyDmMsg = onDocumentCreated(
  // データベース（Firestore）が nam5（アメリカ）にあるので、書き込みで動く関数は同じアメリカ（us-central1）に置く（東京だと作れない）
  { document: 'ckDm/{tid}/m/{mid}', region: 'us-central1', memory: '256MiB' },
  async (event) => {
    const m = event.data ? event.data.data() : null;
    try { console.log('beauty dm ' + JSON.stringify(await dm.onMsg(admin.firestore(), admin.messaging(), event.params.tid, m, Date.now()))); } catch (e) { console.log('beauty dm error ' + e); }
  }
);

// 🧹 受付v216: ユーザーの名簿から消した時に、カードの下・相談・写真なども消す
//   デプロイ: firebase deploy --only functions:beautyUserGone,functions:beautyDaily
exports.beautyUserGone = onDocumentDeleted(
  { document: 'checkinUsers/{uid}', region: 'us-central1', memory: '256MiB', timeoutSeconds: 300 },
  async (event) => {
    const u = event.data ? event.data.data() : null;
    try { console.log('beauty gone ' + JSON.stringify(await gone.onGone(admin.firestore(), event.params.uid, u))); } catch (e) { console.log('beauty gone error ' + e); }
  }
);

// 🤖 NAVIGATOR バグ報告の「見立て」：外の Claude が報告を読み（fbTriageQueue）、見立て・直した記録を書き戻す（fbTriageWrite）。中身は triage.js
//   鍵はシークレット TRIAGE_KEY（firebase functions:secrets:set TRIAGE_KEY）。ヘッダー X-Triage-Key が違えば 401。
//   ブラウザからは呼ばないので CORS は付けない。外から呼ぶので invoker は public（鍵で守る）。
//   デプロイ: firebase deploy --only functions:fbTriageQueue,functions:fbTriageWrite
// 💜 受付 v185: はじめての方の登録（紹介者の QR・友だちの招待リンク）→ すぐカードを作る（オーナーが「すぐ使える」をオンにした時だけ）
const join = require('./join');
exports.beautyJoin = onDocumentCreated(
  { document: 'ckApply/{id}', region: 'us-central1', memory: '256MiB' },   // データベースと同じアメリカ（上の beautyDmMsg と同じ理由）
  async (event) => {
    const a = event.data ? event.data.data() : null;
    try { console.log('beauty join ' + JSON.stringify(await join.onApply(admin.firestore(), event.params.id, a, Date.now(), admin.firestore.FieldValue.serverTimestamp()))); }
    catch (e) { console.log('beauty join error ' + e); }
  });

const { onRequest } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const triage = require('./triage');
const TRIAGE_KEY = defineSecret('TRIAGE_KEY');
const triageOpts = { region: 'asia-northeast1', memory: '256MiB', secrets: [TRIAGE_KEY], invoker: 'public', maxInstances: 2 };
const triageSend = (res, r) => res.status(r.status).set('Cache-Control', 'no-store').json(r.body);
exports.fbTriageQueue = onRequest(triageOpts, async (req, res) => {
  try { triageSend(res, await triage.queue(admin.firestore(), req, TRIAGE_KEY.value())); } catch (e) { console.log('triage queue error ' + e); res.status(500).json({ error: 'internal' }); }
});
exports.fbTriageWrite = onRequest(triageOpts, async (req, res) => {
  try { triageSend(res, await triage.write(admin.firestore(), req, TRIAGE_KEY.value(), Date.now())); } catch (e) { console.log('triage write error ' + e); res.status(500).json({ error: 'internal' }); }
});

// ── 2026-12: NAVIGATOR カレンダーの接続（リモート MCP・OAuth）。使える人はオーナーと、新機能のテスト「Claude との接続」の人 ──
//   Claude のカスタム接続に「この関数の URL（…a.run.app）/mcp」を入れる。手順は docs/navmcp.md
const navmcp = require('./navmcp');
exports.navMcp = onRequest({ region: 'asia-northeast1', memory: '256MiB', invoker: 'public', maxInstances: 2, timeoutSeconds: 30 }, async (req, res) => {
  try {
    const r = await navmcp.handle(admin.firestore(), req, { now: Date.now(), verify: (t) => admin.auth().verifyIdToken(t) });
    res.status(r.status); Object.keys(r.headers || {}).forEach((k) => res.set(k, r.headers[k]));
    if (r.body === '' || r.body == null) res.end(); else if (typeof r.body === 'string') res.send(r.body); else res.json(r.body);
  } catch (e) { console.log('navMcp error ' + e); res.status(500).json({ error: 'internal' }); }
});

// ── 2026-12: 💬 マイブー（/myboo/）の頭。Claude と話す・覚える・振り返る（中身は boo.js・説明は docs/myboo.md）──
//   呼び出し型（onCall）なので、Firebase のログインを関数の入口で確かめる。匿名ログインは断る。
//   鍵はシークレット ANTHROPIC_API_KEY（firebase functions:secrets:set ANTHROPIC_API_KEY）。リポジトリには書かない。
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const boo = require('./boo');
const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
let booClient = null;
// 拒否された時は、Anthropic 側が別のモデルで答え直す（fallbacks: 'default'）
function booClaude(params) {
  if (!booClient) { const m = require('@anthropic-ai/sdk'); const Anthropic = m.default || m; booClient = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() }); }
  return booClient.beta.messages.create(Object.assign({ betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, params));
}
// できた文字から onText に渡しながら、最後に全体を返す（関数 booTurn 用）
function booClaudeStream(params, onText) {
  if (!onText) return booClaude(params);
  if (!booClient) { const m = require('@anthropic-ai/sdk'); const Anthropic = m.default || m; booClient = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() }); }
  const s = booClient.beta.messages.stream(Object.assign({ betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, params));
  s.on('text', (d) => onText(d));
  return s.finalMessage();
}
// 声（boo-voice.js）。Google の文字起こしと読み上げを、関数のサービスアカウントで呼ぶ（新しい鍵は要らない）
const booVoice = require('./boo-voice');
let booTok = null;
async function booToken() {
  if (!booTok || booTok.until < Date.now()) { const t = await admin.credential.applicationDefault().getAccessToken(); booTok = { v: t.access_token, until: Date.now() + Math.max(0, (t.expires_in || 0) - 120) * 1000 }; }
  return booTok.v;
}
const booGoogle = booVoice.google({ project: process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT, token: booToken });
exports.booTalk = onCall({ region: 'asia-northeast1', memory: '256MiB', secrets: [ANTHROPIC_API_KEY], invoker: 'public', maxInstances: 3, timeoutSeconds: 120 }, async (req) => {
  const prov = req.auth && req.auth.token && req.auth.token.firebase ? req.auth.token.firebase.sign_in_provider : '';
  if (!req.auth || prov === 'anonymous') throw new HttpsError('unauthenticated', 'ログインしてください');
  try {
    return await boo.handle(admin.firestore(), req.auth.uid, req.data, { claude: booClaude, now: Date.now(), voice: { hear: booGoogle.hear, engines: { google: booGoogle.say } } });
  } catch (e) {
    if (e && e.boo) throw new HttpsError(e.code, e.message);
    console.log('booTalk error ' + e);
    throw new HttpsError('internal', 'うまく返事ができませんでした。少し待ってからもう一度送ってください');
  }
});

// 💬 マイブーの1往復（聞く→考える→声）を1回でまとめ、できた分から返す（boo.js の turn）。1行に1つの JSON。
//   呼び出し型（onCall）で少しずつ返すには firebase-functions を大きく上げる必要があり、ほかの関数も巻き込むので、ふつうの HTTP の形にしている。
//   場所：データベース（nam5）と文字起こしの拠点がアメリカなので us-central1 が本命。東京にも置き、画面で切り替えて速さを比べる。
//   合言葉（ID トークン）は本文に入れる。前もっての確かめ（CORS の preflight）で太平洋をもう1往復しないように、text/plain で受ける。
exports.booTurn = onRequest({ region: ['us-central1', 'asia-northeast1'], memory: '512MiB', secrets: [ANTHROPIC_API_KEY], invoker: 'public', cors: ['https://hktymc18.github.io'], maxInstances: 3, timeoutSeconds: 120 }, async (req, res) => {
  const now = Date.now(), emit = (o) => { if (!res.writableEnded && !res.destroyed) res.write(JSON.stringify(o) + '\n'); };
  res.set({ 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no', 'x-content-type-options': 'nosniff' });
  try {
    let d = null, u = null;
    if (req.method === 'POST') { try { d = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; } catch (e) { d = null; } }
    try { u = d && typeof d.token === 'string' ? await admin.auth().verifyIdToken(d.token) : null; } catch (e) { u = null; }
    if (!u || (u.firebase && u.firebase.sign_in_provider) === 'anonymous') { res.status(401); emit({ k: 'err', code: 'unauthenticated', message: 'ログインしてください' }); return; }
    emit({ k: 'open', pad: ' '.repeat(1024) });   // すぐ1KB送る（少ない量だと、ためてから渡すブラウザがあるため）
    const deps = { claude: booClaudeStream, now, voice: { hear: booGoogle.hear, engines: { google: booGoogle.say } } };
    if (d.warm === true) { const [w] = await Promise.all([boo.warm(admin.firestore(), u.uid, d, deps), booToken()]); emit(w); return; }
    console.log('booTurn ms ' + JSON.stringify(await boo.turn(admin.firestore(), u.uid, d, deps, emit)));   // 中身は書かない（かかった時間だけ）
  } catch (e) {
    if (!(e && e.boo)) console.log('booTurn error ' + e);
    emit({ k: 'err', code: (e && e.boo && e.code) || 'internal', message: e && e.boo ? e.message : 'うまく返事ができませんでした。少し待ってからもう一度送ってください' });
  } finally { res.end(); }
});

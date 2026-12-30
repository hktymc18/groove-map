/**
 * 📊 受付 v191: 稼働のお知らせ（指定した人に、指定した系列のその日の「来た人・来ていない人」を NAVIGATOR の通知で送る）
 *   受付で「受付を終了」すると、受付のページが kadouQueue/{ユニオン}_{YYYYMMDD} を置く（その日のイベントの時だけ）。
 *   sendReminders（5分ごと）の最初に tick() が、置いてから3分以上たったものを1つずつ処理する
 *   （新しい関数を作ると、作る時に呼び出しの権限の設定が要るため、今ある関数に入れる。何も無い時の読み取りは1回だけ）。
 *     1. その日のそのユニオンのイベント（集計に入れないものは除く）が、全部「受付を終了」していること
 *        （1つでも受付中なら送らない＝最後のイベントの受付終了で送る）
 *     2. checkinUnions/{ユニオン}.kadouNotify = { 受け取る人の uid: ['系列', …] } に設定があること
 *     3. kadouSent/{ユニオン}_{YYYYMMDD} が無いこと（1日1回。終了→取り消し→終了でも2回は送らない）
 *   来た人＝その日のイベントの出席（attendance の union＝そのユニオン・申請中／却下は除く）。
 *   数える人＝名簿の有効な人（無効・休止は除く）で、名簿に登録した日がその日以前・系列が選んだもの（研修生も入れる）。
 *   受付の画面（集計の稼働率 ckRateRows）と同じ決まり。タップで受付の #kadou（その場の状況）を開く（sw.js の gm-kadou）。
 */
const DELAY = 3 * 60000;   // 「受付を終了」の直前に入る出席（徴収なしの人など）を待つ
const LINK = 'https://hktymc18.github.io/groove-map/checkin/index.html#kadou=';
const MAXN = 6;            // 来ていない人の名前は系列ごとに6人まで（ほか N人）

function jst(ms) { return new Date((ms == null ? Date.now() : ms) + 9 * 3600000); }
function ymd(d) { return d.toISOString().slice(0, 10); }
function normName(s) { return String(s || '').normalize('NFKC').replace(/[\s　]/g, ''); }
function tsDay(t) {
  if (!t) return '';
  const ms = typeof t.toMillis === 'function' ? t.toMillis() : (t.seconds ? t.seconds * 1000 : (typeof t === 'number' ? t : Date.parse(t)));
  return isNaN(ms) ? '' : ymd(jst(ms));
}
function memberOff(m) { return m.active === false || !!m.resting; }
function md(day) { return (+day.slice(5, 7)) + '/' + (+day.slice(8, 10)); }

// 系列ごとの「来た人・来ていない人」（受付の画面 #kadou と同じ計算）
function tally(members, came, day, groups) {
  const want = {};
  groups.forEach((g) => { want[normName(g)] = g; });
  const by = {};
  members.forEach((m) => {
    if (memberOff(m)) return;
    const since = tsDay(m.createdAt);
    if (since && since > day) return;
    const k = normName(m.group);
    if (!want[k]) return;
    const b = by[k] = by[k] || { g: want[k], came: [], absent: [] };
    (came[m.no] ? b.came : b.absent).push(m);
  });
  return groups.map((g) => by[normName(g)] || { g, came: [], absent: [] });
}
// 通知の本文（系列ごとに1行）
function bodyOf(rows) {
  return rows.map((r) => {
    const n = r.came.length + r.absent.length;
    if (!n) return `${r.g}系列：名簿に人がいません`;
    if (!r.absent.length) return `${r.g}系列 ${n}/${n}人・全員来ました`;
    const names = r.absent.slice(0, MAXN).map((m) => m.name || m.no).join('、');
    return `${r.g}系列 ${r.came.length}/${n}人・来ていない：${names}` + (r.absent.length > MAXN ? ` ほか${r.absent.length - MAXN}人` : '');
  }).join('\n');
}

// 1つのユニオンの1日分。送った人数などを返す（送らない時は理由）
async function one(db, un, day, send) {
  const d8 = day.replace(/-/g, '');
  const sentRef = db.collection('kadouSent').doc(un + '_' + d8);
  if ((await sentRef.get()).exists) return { skip: 'sent' };
  const ud = (await db.collection('checkinUnions').doc(un).get()).data() || {};
  const cfg = ud.kadouNotify || {};
  const to = Object.keys(cfg).filter((uid) => Array.isArray(cfg[uid]) && cfg[uid].length);
  if (!to.length) return { skip: 'nocfg' };
  const evs = (await db.collection('checkinEvents').where('date', '==', day).get()).docs
    .map((d) => Object.assign({ id: d.id }, d.data()))
    .filter((e) => e.noStat !== true && ((e.unions || []).indexOf(un) >= 0 || e.hostUnion === un));
  if (!evs.length) return { skip: 'noev' };
  if (evs.some((e) => e.recClosed !== true)) return { skip: 'open' };   // まだ受付中のイベントがある
  const came = {};
  for (const e of evs) {
    const qs = await db.collection('checkinEvents').doc(e.id).collection('attendance').where('union', '==', un).get();
    qs.forEach((a) => { const x = a.data() || {}; if (x.status === 'pending' || x.status === 'rejected') return; came[x.no || a.id] = 1; });
  }
  const members = (await db.collection('checkinMembers').where('union', '==', un).get()).docs.map((d) => Object.assign({ no: d.id }, d.data()));
  const title = `📊 稼働 ${md(day)} ${un}`;
  const sent = {};
  for (const uid of to) {
    const u = (await db.collection('users').doc(uid).get()).data();
    if (!u || u.status === 'disabled' || u.deleted) continue;
    const rows = tally(members, came, day, cfg[uid]);
    try { sent[uid] = (await send(uid, title, bodyOf(rows), un, d8)) ? 1 : 0; } catch (e) { sent[uid] = 0; console.log(`kadou push error uid=${uid}: ${e}`); }
  }
  await sentRef.set({ un, day, at: Date.now(), sent, events: evs.map((e) => e.id), came: Object.keys(came).length });
  return { sent };
}

// NAVIGATOR の通知の登録先（users/{uid}/fcmTokens）へ。タップで受付の #kadou を開く（sw.js の gm-kadou）
function makeSend(admin, db) {
  return async (uid, title, body, un, d8) => {
    const ts = await db.collection('users').doc(uid).collection('fcmTokens').get();
    const tokens = ts.docs.map((t) => t.id);
    if (!tokens.length) return false;
    const link = LINK + encodeURIComponent(un) + '_' + d8;
    const res = await admin.messaging().sendEachForMulticast({
      tokens,
      data: { title, body, url: link },
      webpush: {
        // 急ぎの印（normal だと iPhone がロックを開くまで後回しにすることがある）。
        // tag は日ごとに分ける（毎回同じだと、前の通知が残っている時に音もなく置きかわって気づけない）
        headers: { Urgency: 'high', TTL: '43200' },
        notification: { title, body, icon: 'https://hktymc18.github.io/groove-map/checkin/icon-192.png', badge: 'https://hktymc18.github.io/groove-map/checkin/icon-192.png', tag: 'gm-kadou-' + un + '-' + d8 },
        fcmOptions: { link },
      },
    });
    return res.successCount > 0;
  };
}

// 5分ごと（sendReminders の最初）。置いてから3分以上たった kadouQueue を処理して消す
async function tick(admin, opt) {
  opt = opt || {};
  const db = admin.firestore(), now = opt.now == null ? Date.now() : opt.now;
  const qs = await db.collection('kadouQueue').where('at', '<=', now - DELAY).limit(20).get();
  if (qs.empty) return null;
  const send = opt.send || makeSend(admin, db), out = {};
  for (const q of qs.docs) {
    const x = q.data() || {};
    await q.ref.delete();   // 先に消す（失敗しても何度も繰り返さない。次の「受付を終了」でまた置かれる）
    if (!x.un || !/^\d{4}-\d{2}-\d{2}$/.test(x.date || '')) continue;
    try { out[q.id] = await one(db, x.un, x.date, send); } catch (e) { out[q.id] = { error: String(e) }; console.log(`kadou error ${q.id}: ${e}`); }
  }
  console.log(`kadou: ${JSON.stringify(out)}`);
  return out;
}

module.exports = { makeSend, tick, one, tally, bodyOf, normName, DELAY };

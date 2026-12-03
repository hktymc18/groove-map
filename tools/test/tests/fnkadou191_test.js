// 受付 v191：サーバーのプログラム（functions/kadou.js）。稼働のお知らせ
//   （にせのデータベース・にせの通知で試す。本物には触らない。名前はすべて架空）
const path = require('path');
const K = require(path.join(__dirname, '../../../functions/kadou.js'));
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const DAY = '2026-12-03', NOW = Date.parse('2026-12-03T12:00:00Z');
// にせの Firestore（パスで持つ）
function fakeDb(store) {
  const snap = (p) => ({ id: p.split('/').pop(), ref: ref(p), exists: !!store[p], data: () => store[p] && JSON.parse(JSON.stringify(store[p])) });
  const ref = (p) => ({ id: p.split('/').pop(), path: p,
    get: async () => snap(p), set: async (o) => { store[p] = JSON.parse(JSON.stringify(o)); }, delete: async () => { delete store[p]; },
    collection: (n) => col(p + '/' + n) });
  const col = (base, fs) => {
    fs = fs || [];
    const docs = () => Object.keys(store).filter((k) => k.indexOf(base + '/') === 0 && k.slice(base.length + 1).indexOf('/') < 0)
      .filter((k) => fs.every(([f, op, v]) => op === '==' ? store[k][f] === v : op === '<=' ? store[k][f] <= v : false)).map(snap);
    const q = { where: (f, op, v) => col(base, fs.concat([[f, op, v]])), limit: () => q,
      get: async () => { const d = docs(); return { empty: !d.length, size: d.length, docs: d, forEach: (fn) => d.forEach(fn) }; },
      doc: (id) => ref(base + '/' + id) };
    return q;
  };
  return { collection: (n) => col(n) };
}
const base = () => ({
  'checkinUnions/U1': { kadouNotify: { up1: ['見本 上田'], ld1: ['見本上田', '見本 森'], none: [] } },
  'users/up1': { name: '見本 上田', status: 'active' },
  'users/ld1': { name: '見本 長', status: 'active' },
  'users/none': { name: '見本 なし' },
  'checkinEvents/e1': { date: DAY, unions: ['U1', 'U2'], hostUnion: 'U1', recClosed: true },
  'checkinEvents/e2': { date: DAY, unions: ['U1'], recClosed: true },
  'checkinEvents/e9': { date: DAY, unions: ['U1'], recClosed: false, noStat: true },   // 集計に入れないイベントは見ない
  'checkinEvents/eX': { date: '2026-12-02', unions: ['U1'], recClosed: false },        // ほかの日
  // 出席
  'checkinEvents/e1/attendance/A1': { no: 'A1', union: 'U1' },
  'checkinEvents/e2/attendance/A2': { no: 'A2', union: 'U1' },
  'checkinEvents/e1/attendance/A3': { no: 'A3', union: 'U1', status: 'pending' },     // 申請中は来ていない
  'checkinEvents/e1/attendance/B1': { no: 'B1', union: 'U2' },                         // 合同イベントのほかのユニオン
  // 名簿
  'checkinMembers/A1': { name: '見本 一', union: 'U1', group: '見本 上田' },
  'checkinMembers/A2': { name: '見本 二', union: 'U1', group: '見本上田', trainee: true },
  'checkinMembers/A3': { name: '見本 三', union: 'U1', group: '見本 上田' },
  'checkinMembers/A4': { name: '見本 四', union: 'U1', group: '見本 上田', active: false },                       // 無効は数えない
  'checkinMembers/A5': { name: '見本 五', union: 'U1', group: '見本 上田', createdAt: Date.parse('2026-12-05T00:00:00Z') },  // 登録前
  'checkinMembers/A6': { name: '見本 六', union: 'U1', group: '見本 森' },
  'checkinMembers/B1': { name: '見本 外', union: 'U2', group: '見本 上田' },
  'kadouQueue/U1_20261203': { un: 'U1', date: DAY, at: NOW - 5 * 60000 },
});
(async () => {
  // ── 送る ──
  let store = base(), sent = [];
  const send = async (uid, title, body, un, d8) => { sent.push({ uid, title, body, un, d8 }); return true; };
  let r = await K.tick({ firestore: () => fakeDb(store) }, { now: NOW, send });
  const s1 = sent.find((x) => x.uid === 'up1'), s2 = sent.find((x) => x.uid === 'ld1');
  c('全部受付終了 → 設定した人に送る（系列が空の人には送らない）', sent.length === 2 && !sent.find((x) => x.uid === 'none'), JSON.stringify(sent));
  c('題名は「📊 稼働 12/3 U1」・リンク用にユニオンと日付', s1 && s1.title === '📊 稼働 12/3 U1' && s1.un === 'U1' && s1.d8 === '20261203');
  c('来た人・来ていない人（申請中は来ていない・無効と登録前は数えない・研修生も数える・表記ゆれをそろえる）', s1 && s1.body === '見本 上田系列 2/3人・来ていない：見本 三', s1 && s1.body);
  c('系列を2つ選んだ人には2行', s2 && s2.body.split('\n').length === 2 && /見本 森系列 0\/1人・来ていない：見本 六/.test(s2.body), s2 && s2.body);
  c('送った印（kadouSent）を残し、順番待ち（kadouQueue）は消す', !!store['kadouSent/U1_20261203'] && !store['kadouQueue/U1_20261203'] && store['kadouSent/U1_20261203'].came === 2);
  // ── 2回目は送らない ──
  sent = []; store['kadouQueue/U1_20261203'] = { un: 'U1', date: DAY, at: NOW - 5 * 60000 };
  r = await K.tick({ firestore: () => fakeDb(store) }, { now: NOW, send });
  c('終了→取り消し→終了 でも2回は送らない', sent.length === 0 && r['U1_20261203'].skip === 'sent', JSON.stringify(r));
  // ── まだ受付中のイベントがある時は送らない ──
  store = base(); store['checkinEvents/e2'].recClosed = false; sent = [];
  r = await K.tick({ firestore: () => fakeDb(store) }, { now: NOW, send });
  c('その日のイベントが1つでも受付中なら送らない（最後の受付終了で送る）', sent.length === 0 && r['U1_20261203'].skip === 'open' && !store['kadouSent/U1_20261203']);
  // ── 置いてから3分たっていない時は待つ ──
  store = base(); store['kadouQueue/U1_20261203'].at = NOW - 60000; sent = [];
  r = await K.tick({ firestore: () => fakeDb(store) }, { now: NOW, send });
  c('「受付を終了」から3分は待つ（直前に入る出席を取りこぼさない）', r === null && sent.length === 0 && !!store['kadouQueue/U1_20261203']);
  // ── 設定が無いユニオンは何もしない ──
  store = base(); store['checkinUnions/U1'] = {}; sent = [];
  r = await K.tick({ firestore: () => fakeDb(store) }, { now: NOW, send });
  c('設定が無いユニオンは送らない', sent.length === 0 && r['U1_20261203'].skip === 'nocfg');
  // ── 止められたアカウントには送らない ──
  store = base(); store['users/up1'].status = 'disabled'; sent = [];
  await K.tick({ firestore: () => fakeDb(store) }, { now: NOW, send });
  c('止められたアカウントには送らない', sent.length === 1 && sent[0].uid === 'ld1');
  // ── 合同イベントのほかのユニオン ──
  store = base(); store['checkinUnions/U2'] = { kadouNotify: { u2: ['見本 上田'] } }; store['users/u2'] = { name: '見本 二組' };
  store['kadouQueue/U2_20261203'] = { un: 'U2', date: DAY, at: NOW - 5 * 60000 }; sent = [];
  await K.tick({ firestore: () => fakeDb(store) }, { now: NOW, send });
  const s3 = sent.find((x) => x.uid === 'u2');
  c('合同イベント：ほかのユニオンは、そのユニオンの出席と名簿で数える', s3 && s3.body === '見本 上田系列 1/1人・全員来ました', s3 && s3.body);
  // ── 本文を切る ──
  const many = []; for (let i = 0; i < 10; i++) many.push({ no: 'M' + i, name: '見本 ' + i, group: 'G', union: 'U' });
  const b = K.bodyOf(K.tally(many, {}, DAY, ['G']));
  c('来ていない人が多い時は6人まで・ほか N人', b === 'G系列 0/10人・来ていない：見本 0、見本 1、見本 2、見本 3、見本 4、見本 5 ほか4人', b);
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

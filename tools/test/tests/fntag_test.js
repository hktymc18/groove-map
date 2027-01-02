// くり返し送る通知の「名札（tag）」が毎回ちがうこと（同じだと、前の通知が残っている時に音もなく置きかわって気づけない）
//   稼働・棚卸し・期限切れ ToDo・定時リマインダー・テスト通知。functions/index.js を、にせの Firestore と通知で動かす（架空のデータ）
const path = require('path'), Module = require('module');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const RealDate = Date;
let NOW = RealDate.parse('2026-12-30T00:00:05Z'); // 日本時間 12/30 9:00
global.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
let store = {}, sent = [];
const cp = (d) => d === undefined ? undefined : JSON.parse(JSON.stringify(d));
const ref = (p) => ({ path: p, id: p.split('/').pop(), get parent() { return col(p.split('/').slice(0, -1).join('/')); },
  get: async () => snap(p), delete: async () => { delete store[p]; },
  set: async (d, o) => { store[p] = Object.assign({}, o && o.merge ? store[p] : {}, cp(d)); }, collection: (n) => col(p + '/' + n) });
const snap = (p) => ({ id: p.split('/').pop(), exists: store[p] !== undefined, data: () => cp(store[p]), ref: ref(p) });
const res = (ks) => { const docs = ks.map(snap); return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f) }; };
const OPS = { '==': (a, b) => a === b, '<=': (a, b) => a <= b, '<': (a, b) => a < b };
const col = (p, fs) => { fs = fs || []; const q = { id: p.split('/').pop(), get parent() { return p.indexOf('/') < 0 ? null : ref(p.split('/').slice(0, -1).join('/')); },
  doc: (id) => ref(p + '/' + id), where: (f, op, v) => col(p, fs.concat([[f, op, v]])), limit: () => q,
  get: async () => res(Object.keys(store).filter((k) => k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') < 0 && fs.every(([f, op, v]) => OPS[op](store[k][f], v)))) }; return q; };
const db = { collection: (n) => col(n), collectionGroup: (n) => ({ get: async () => res(Object.keys(store).filter((k) => k.split('/').slice(-2)[0] === n)) }) };
const firestore = () => db; firestore.FieldValue = {};
const admin = { initializeApp() {}, firestore, messaging: () => ({ sendEachForMulticast: async (m) => { sent.push(m); return { successCount: m.tokens.length, failureCount: 0, responses: m.tokens.map(() => ({ success: true })) }; } }) };
const pass = (o, f) => f || o, fn = { onSchedule: pass, onRequest: pass, onCall: pass, onDocumentCreated: pass, onDocumentDeleted: pass, onDocumentWritten: pass, onDocumentUpdated: pass, defineSecret: () => ({ value: () => '' }), HttpsError: Error, setGlobalOptions() {} };
const load = Module._load;
Module._load = function (n, ...a) {
  if (n === 'firebase-admin') return admin;
  if (/^firebase-(functions|admin)\//.test(n)) return fn;
  if (/\.\/(usage|purge)$/.test(n)) return { run: async () => {} };
  return load.call(this, n, ...a);
};
const F = require(path.join(__dirname, '../../../functions/index.js'));
const K = require(path.join(__dirname, '../../../functions/kadou.js')), I = require(path.join(__dirname, '../../../functions/inventory.js'));
const log = console.log; const quiet = async (f) => { console.log = () => {}; try { await f(); } finally { console.log = log; } };
const base = () => ({ 'users/u1': { name: '見本 一' }, 'users/u1/fcmTokens/t1': { device: 'd1', updatedAt: new Date(NOW).toISOString() } });
const tag = (m) => m.webpush.notification.tag, urg = (m) => m.webpush.headers.Urgency;
(async () => {
  // 稼働
  store = base();
  const k = K.makeSend(admin, db);
  await k('u1', '📊 稼働', '見本', 'U1', '20261229'); await k('u1', '📊 稼働', '見本', 'U1', '20261230');
  c('稼働：日ごとに名札がちがう・急ぎの印・タップ先は今まで通り（gm-kadou で始まる）', sent.length === 2 && tag(sent[0]) !== tag(sent[1]) && sent.every((m) => tag(m).indexOf('gm-kadou-U1') === 0 && urg(m) === 'high'), JSON.stringify(sent.map((m) => [tag(m), urg(m)])));
  // 棚卸し
  sent = []; const inv = I.makeSend(admin, db);
  await inv('u1', '🧹', '見本'); NOW += 7 * 86400000; await inv('u1', '🧹', '見本'); NOW -= 7 * 86400000;
  c('棚卸し：週ごとに名札がちがう・急ぎの印（gm-inv で始まる）', sent.length === 2 && tag(sent[0]) !== tag(sent[1]) && sent.every((m) => tag(m).indexOf('gm-inv') === 0 && urg(m) === 'high'), JSON.stringify(sent.map(tag)));
  // 期限切れ ToDo（9時と12時）
  sent = []; store = base(); store['maps/u1/events/e1'] = { type: 'task', done: false, date: '2026-12-29', title: '見本の ToDo' };
  await quiet(() => F.overdueReminders()); NOW += 3 * 3600000; await quiet(() => F.overdueReminders());
  c('期限切れ ToDo：9時と12時で名札がちがう', sent.length === 2 && tag(sent[0]) === 'gm-overdue-202612300900' && tag(sent[1]) === 'gm-overdue-202612301200', JSON.stringify(sent.map(tag)));
  // sendReminders：予定・定時リマインダー・テスト
  const q = async (eventId) => { store['notifQueue/x'] = { uid: 'u1', eventId, title: '見本', body: '', fireAt: new Date(NOW - 1000).toISOString() }; await quiet(() => F.sendReminders()); };
  sent = []; await q('ev1'); await q('due-digest'); NOW += 5 * 3600000; await q('due-digest'); await q('');
  const t = sent.map(tag);
  c('予定・ToDo は1件ごとの名札のまま', t[0] === 'gm-ev1', t[0]);
  c('定時リマインダー：回ごとに名札がちがう（gm-due で始まる＝タップで ToDo が開く）', t[1] !== t[2] && t[1].indexOf('gm-due-digest-') === 0 && t[2].indexOf('gm-due-digest-') === 0, JSON.stringify(t));
  c('テスト通知：回ごとの名札', /^gm-push-\d{12}$/.test(t[3]), t[3]);
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log = log; console.error(e); process.exit(1); });

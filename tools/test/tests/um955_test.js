// v955：新しく登録したお客さんは、MAP（ユーザー）を開くたびにすぐ取り込む（全員の読み直しは30分に1回のまま）。
//   間は「前に見た後に登録された人」（createdAt）だけを読み、台帳にいない人がいた時だけ全員の取り込みを動かす（架空データ）
const T = require('../lib/head.js')();
const { w, c, sleep, setWH } = T;
T.run(async () => {
  T.login(); setWH(390, 844); w._uxSync && w._uxSync();
  const M = (id, ln, fn, t, o) => Object.assign({ id, lastName: ln, firstName: fn, title: t, parentId: 'r', mapType: 'both', traineeHistory: [] }, o || {});
  w.state.members = [M('r', '架空', '一郎', 'ゴールド', { parentId: '', checkinNo: 'A001' })];
  const now = w.Date.now();
  let cus = [{ uid: 'u1', name: '見本 はなこ', union: 'UA', referrerNo: 'A001', cardToken: 'tok1', visits: 0, active: true, createdAt: now - 3 * 3600000 }];
  let reads = [];
  if (!w.firebase) w.firebase = {};
  if (!w.firebase.firestore) w.firebase.firestore = {};
  if (!w.firebase.firestore.Timestamp) w.firebase.firestore.Timestamp = { fromMillis: ms => ({ _ms: ms }) };
  const qs = L => ({ forEach: f => L.forEach(r => f({ id: r.uid, data: () => JSON.parse(JSON.stringify(r)) })) });
  const q = (name, conds) => ({
    where: (f, op, v) => q(name, conds.concat([[f, op, v]])),
    get: () => {
      reads.push(name + ':' + conds.map(x => x[0]).join('+'));
      let L = name === 'checkinUsers' ? cus : [];
      conds.forEach(([f, op, v]) => { L = L.filter(r => op === '==' ? r[f] === v : (r[f] || 0) > ((v && v._ms != null) ? v._ms : v)); });
      return Promise.resolve(qs(L));
    }
  });
  w.db.collection = name => Object.assign(q(name, []), { get: () => Promise.resolve(qs(name === 'checkinUnions' ? [{ uid: 'UA' }] : [])), doc: id => w.db.doc(name + '/' + id) });
  w.db.doc = p => ({ get: () => Promise.resolve({ exists: p.indexOf('checkinConfig') === 0, data: () => (p.indexOf('checkinConfig') === 0 ? { testers: ['tester'] } : null) }), set: () => Promise.resolve() });
  w.currentUser.union = 'UA'; w.currentUser.uid = 'tester'; w._bxTesters = null; w._umMode = true;
  const ls = w.localStorage;
  ['gm_umCk_tester', 'gm_umCkNew_tester'].forEach(k => ls.removeItem(k));
  const by = uid => w.state.members.find(m => m.ckNo === uid && !m.deleted);
  const full = () => reads.filter(r => r === 'checkinUsers:union').length;
  const lite = () => reads.filter(r => r === 'checkinUsers:union+createdAt').length;

  w.umCkNew(); await sleep(120);
  c('初めては全員を読む', full() === 1 && lite() === 0 && !!by('u1'));
  w.umCkNew(); await sleep(120);
  c('30分たっていない間は、新しく登録した人だけを読む（全員は読まない）', full() === 1 && lite() === 1, JSON.stringify(reads));
  cus.push({ uid: 'u2', name: 'テスト 清水', union: 'UA', referrerNo: 'A001', cardToken: 'tok2', visits: 0, active: true, createdAt: w.Date.now() });
  w.umCkNew(); await sleep(150);
  c('新しく登録した人がいたら、すぐ台帳に入る', !!by('u2') && by('u2').parentId === 'r', JSON.stringify(reads));
  c('その時だけ全員の取り込みを動かす', full() === 2);
  const f0 = full();
  w.umCkNew(); await sleep(120);
  c('もう台帳にいる人は、全員の取り込みを動かさない', full() === f0);
  // 台帳で消した人は、足し直さないし全員の取り込みも動かさない
  by('u2').deleted = true;
  w.umCkNew(); await sleep(120);
  c('台帳で消した人では動かない', full() === f0 && !by('u2'));
  // 30分たったら全員を読む
  ls.setItem('gm_umCk_tester', String(w.Date.now() - 31 * 60000));
  w.umCkNew(); await sleep(150);
  c('30分たったら全員を読み直す', full() === f0 + 1, JSON.stringify([reads.slice(-3), w._umCkBusy, ls.getItem('gm_umCk_tester')]));
  // ユーザー台帳を見ていない時は何もしない
  w._umMode = false; const r1 = reads.length;
  w.umCkNew(); await sleep(60);
  c('ユーザー台帳を見ていない時は読まない', reads.length === r1);
  c('索引（checkinUsers の union・createdAt）がある', JSON.parse(require('fs').readFileSync(require('path').join(__dirname, '../../../firestore.indexes.json'), 'utf8')).indexes.some(i => i.collectionGroup === 'checkinUsers' && i.fields.map(f => f.fieldPath).join() === 'union,createdAt'));
});

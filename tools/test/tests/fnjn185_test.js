// 受付 v185：はじめての方の登録 → すぐカード（functions/join.js）。にせのデータベース（架空データ）
//   オーナーが「すぐ使える」をオンの時だけ。入口は紹介者の QR・友だちの招待リンクだけ（会場の QR はだめ）。
//   紹介者・ユニオンは入口の値を使う（登録ページから来た値は使わない）。1つの入口から1日10人まで
const path = require('path');
const J = require(path.join(__dirname, '../../../functions/join.js'));
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
function fakeDb(store) {
  const cp = (d) => d === undefined ? undefined : JSON.parse(JSON.stringify(d));
  const snap = (p) => ({ id: p.split('/').pop(), exists: store[p] !== undefined, data: () => cp(store[p]) });
  const setp = (p, d, o) => { store[p] = o && o.merge ? Object.assign({}, store[p] || {}, cp(d)) : cp(d); };
  const ref = (p) => ({ path: p, get: async () => snap(p), set: async (d, o) => setp(p, d, o) });
  const col = (p, fs) => ({ doc: (id) => ref(p + '/' + id), where: (f, op, v) => col(p, (fs || []).concat([[f, v]])),
    get: async () => ({ docs: Object.keys(store).filter((k) => k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') < 0).filter((k) => (fs || []).every(([f, v]) => store[k][f] === v)).map(snap) }) });
  return { collection: (n) => col(n), batch: () => { const ops = []; return { set: (r, d, o) => ops.push(() => setp(r.path, d, o)), commit: async () => ops.forEach((f) => f()) }; } };
}
(async () => {
  const now = Date.UTC(2026, 10, 29, 3, 0), TS = 'TS';
  const base = (x) => Object.assign({ 'checkinConfig/beauty': { instant: true },
    'ckJoin/r_aaaa': { kind: 'ref', union: 'REVE', refNo: 'P004', refName: '見本 紹介' },
    'ckJoin/f_bbbb': { kind: 'friend', union: 'REVE', refNo: 'P004', refName: '見本 紹介', invUid: 'u100', invName: '見本 はなこ' },
    'ckJoin/v_evA': { kind: 'venue', union: 'REVE', evId: 'evA' } }, x || {});
  const ap = (join, x) => Object.assign({ join, name: '見本 みどり', kana: '', union: 'REVE', refNo: 'P004', refName: '見本 紹介', invUid: '', invName: '', evId: '', ok: true, st: 'wait' }, x || {});
  {
    const store = base({ 'checkinConfig/beauty': { instant: false }, 'ckApply/a1': ap('r_aaaa') });
    const r = await J.onApply(fakeDb(store), 'a1', store['ckApply/a1'], now, TS);
    c('「すぐ使える」がオフなら何もしない（受付で読む）', r.skip === 'off' && store['ckApply/a1'].st === 'wait' && !Object.keys(store).some((k) => k.indexOf('cards/') === 0));
  }
  {
    const store = base({ 'ckApply/a1': ap('r_aaaa', { refNo: 'X999', refName: 'にせ', union: 'ANTARES' }) });
    const r = await J.onApply(fakeDb(store), 'a1', store['ckApply/a1'], now, TS);
    const uid = r.uid, cu = store['checkinUsers/' + uid], a = store['ckApply/a1'], card = store['cards/' + a.tok];
    c('紹介者の QR：名簿・カード・番号→カードを作る', /^u\d{17}$/.test(uid || '') && !!cu && !!card && store['cardClaims/' + uid].t === a.tok && /^[0-9a-f]{32}$/.test(a.tok), JSON.stringify(r));
    c('紹介者・ユニオンは入口の値（登録ページの値は使わない）', cu.referrerNo === 'P004' && cu.referrer === '見本 紹介' && cu.union === 'REVE' && card.referrerNo === 'P004' && card.union === 'REVE', JSON.stringify(cu));
    c('来場は0回・アプリで登録の印', cu.visits === 0 && card.visits === 0 && cu.createdBy === 'self' && cu.firstEv === '' && card.kind === 'user' && card.no === uid);
    c('登録は done（すぐカードに変わる）', a.st === 'done' && a.uid === uid && a.self === true && a.selfAt === now && a.by === 'self');
  }
  {
    const store = base({ 'ckApply/a2': ap('f_bbbb', { refNo: 'P004', invUid: 'u100', invName: '見本 はなこ' }) });
    const r = await J.onApply(fakeDb(store), 'a2', store['ckApply/a2'], now, TS);
    const a = store['ckApply/a2'], card = store['cards/' + a.tok], cu = store['checkinUsers/' + r.uid];
    c('友だちの招待リンク：招待した人を名簿とカードに（「来てくれた」は、はじめて受付に来た時）', cu.invUid === 'u100' && cu.invName === '見本 はなこ' && card.invUid === 'u100' && !Object.keys(store['cards/' + a.tok]).some((k) => /^inv_/.test(k)));
  }
  {
    const store = base({ 'ckApply/a3': ap('v_evA', { refNo: '', refName: '', evId: 'evA' }) });
    const r = await J.onApply(fakeDb(store), 'a3', store['ckApply/a3'], now, TS);
    c('会場の QR からは作らない', r.ng === 'join' && store['ckApply/a3'].st === 'ng' && !Object.keys(store).some((k) => k.indexOf('cards/') === 0));
  }
  {
    const store = base({ 'ckApply/a4': ap('r_aaaa', { name: '   ' }) });
    const r = await J.onApply(fakeDb(store), 'a4', store['ckApply/a4'], now, TS);
    c('名前が空なら作らない', r.ng === 'name');
  }
  {
    const store = base();
    const dayStart = Date.UTC(2026, 10, 28, 15, 0);   // 11/29 0:00（日本時間）
    for (let i = 0; i < 10; i++) store['ckApply/t' + i] = Object.assign(ap('r_aaaa'), { st: 'done', self: true, selfAt: dayStart + 60000 * i });
    store['ckApply/y0'] = Object.assign(ap('r_aaaa'), { st: 'done', self: true, selfAt: dayStart - 60000 });   // きのう
    store['ckApply/z0'] = Object.assign(ap('f_bbbb'), { st: 'done', self: true, selfAt: dayStart + 1 });   // ほかの入口
    store['ckApply/n1'] = ap('r_aaaa');
    const r = await J.onApply(fakeDb(store), 'n1', store['ckApply/n1'], now, TS);
    c('1つの入口から1日10人まで（11人目は ng・受付で読めば登録できる）', r.ng === 'limit' && store['ckApply/n1'].st === 'ng' && store['ckApply/n1'].ng === 'limit', JSON.stringify(r));
    delete store['ckApply/t9']; store['ckApply/n2'] = ap('r_aaaa');
    const r2 = await J.onApply(fakeDb(store), 'n2', store['ckApply/n2'], now, TS);
    c('今日9人なら10人目は作れる（きのうの分・ほかの入口は数えない）', !!r2.uid, JSON.stringify(r2));
    c('上限は10人', J.LIMIT === 10);
  }
  {
    // v199：ユニオンごと（un.{ユニオン}.instant）が全体のスイッチより先
    const s1 = base({ 'checkinConfig/beauty': { instant: true, un: { REVE: { instant: false } } }, 'ckApply/b1': ap('r_aaaa') });
    const r1 = await J.onApply(fakeDb(s1), 'b1', s1['ckApply/b1'], now, TS);
    const s2 = base({ 'checkinConfig/beauty': { instant: false, un: { REVE: { instant: true } } }, 'ckApply/b2': ap('r_aaaa') });
    const r2 = await J.onApply(fakeDb(s2), 'b2', s2['ckApply/b2'], now, TS);
    c('（v199）ユニオンでオフなら作らない・ユニオンでオンなら全体がオフでも作る', r1.skip === 'off' && !!r2.uid, JSON.stringify([r1, r2]));
  }
  {
    const store = base({ 'ckApply/a5': Object.assign(ap('r_aaaa'), { st: 'done' }) });
    const r = await J.onApply(fakeDb(store), 'a5', store['ckApply/a5'], now, TS);
    c('待ちでない登録は何もしない', r.skip === 'not wait');
  }
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

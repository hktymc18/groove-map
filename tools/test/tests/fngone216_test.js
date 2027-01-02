// 受付 v216：お客さんの情報を消す（functions/gone.js）。にせのデータベース（架空データ）
const path = require('path');
const G = require(path.join(__dirname, '../../../functions/gone.js'));
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const DEL = { __del: 1 };
function fakeDb(S) {
  const put = (p, d) => { S[p] = Object.assign({}, S[p], d); Object.keys(S[p]).forEach((k) => { if (S[p][k] === DEL) delete S[p][k]; }); };
  const snap = (p) => ({ id: p.split('/').pop(), exists: S[p] !== undefined, data: () => S[p], ref: ref(p) });
  const ref = (p) => ({ get: async () => snap(p), delete: async () => { delete S[p]; },
    update: async (d) => { if (!S[p]) throw new Error('none'); put(p, d); }, collection: (n) => col(p + '/' + n),
    listCollections: async () => [...new Set(Object.keys(S).filter((k) => k.startsWith(p + '/')).map((k) => k.slice(p.length + 1).split('/')[0]))].map((n) => col(p + '/' + n)) });
  const t = (v, op, x) => (op === '==' ? v === x : op === '<' ? typeof v === 'number' && v < x : typeof v === 'number' && v > x);
  const col = (p, fs = []) => ({ doc: (id) => ref(p + '/' + id), where: (f, op, v) => col(p, fs.concat([[f, op, v]])), limit: () => col(p, fs),
    get: async () => ({ docs: Object.keys(S).filter((k) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/') && fs.every(([f, op, v]) => t(S[k][f], op, v))).map(snap) }) });
  return { collection: (n) => col(n) };
}
(async () => {
  const A = 'a'.repeat(32), B = 'b'.repeat(32), now = Date.UTC(2027, 5, 1), DAY = 86400000, img = 'data:image/jpeg;base64,' + 'A'.repeat(4096);
  {
    const S = { ['cards/' + A]: { no: 'u1' }, ['cards/' + A + '/plan/me']: { goal: 'x' }, ['cards/' + A + '/buddy/me']: { k: 'b_1' }, ['cards/' + A + '/lounge/p']: {}, 'ckBuddy/b_1': {}, 'ckBuddy/b_1/in/b_2': {}, 'ckBuddy/b_2': {},
      ['ckBind/' + A]: {}, 'ckPush/u1': {}, 'ckFollow/u1': {}, 'cardClaims/u1': {}, 'ckLounge/l1': { uid: 'u1' }, 'ckLounge/l1/clap/u9': {}, 'ckLounge/l2': { uid: 'u2' }, 'ckApply/a1': { uid: 'u1', st: 'done' },
      'ckDm/d1': { tk: A }, 'ckDm/d1/m/1': { img }, 'ckDm/d1/olog/o': {}, 'ckDm/d2': { tk: A, rep: { at: 1 } }, 'ckDm/d2/m/1': {}, 'ckDm/d3': { tk: B }, 'ckDm/d3/m/1': {},
      ['cards/' + B]: {}, ['cards/' + B + '/plan/me']: {}, 'checkinEvents/e/attendance/u1': {} };
    const r = await G.onGone(fakeDb(S), 'u1', { cardToken: A });
    c('名簿から消すと、カードの下・相談と写真・通知・ラウンジ・申し込みなどが全部消える（ほかの人の分・出席・対応待ちの報告は残る）',
      Object.keys(S).sort().join() === ['cards/' + B, 'cards/' + B + '/plan/me', 'checkinEvents/e/attendance/u1', 'ckBuddy/b_2', 'ckDm/d2', 'ckDm/d2/m/1', 'ckDm/d3', 'ckDm/d3/m/1', 'ckLounge/l2'].sort().join(), Object.keys(S).join());
    c('数を返す', r.dm === 1 && r.kept === 1 && r.lounge === 1 && r.apply === 1, JSON.stringify(r));
    const S2 = { 'checkinUsers/u1': {}, ['cards/' + A]: {} };
    await G.onGone(fakeDb(S2), 'u1', { cardToken: A });
    c('名簿に戻っている時は消さない', Object.keys(S2).length === 2);
    const S3 = { ['cards/' + A]: {}, 'ckDm/d1': {} };
    await G.onGone(fakeDb(S3), 'u5', { cardToken: '' });
    c('カードの番号がない人では、ほかの人のものを消さない', Object.keys(S3).length === 2);
  }
  {
    const S = { 'ckDm/old': { upAt: now - 366 * DAY }, 'ckDm/old/m/1': {}, 'ckDm/oldRep': { upAt: now - 366 * DAY, rep: { at: 1 } }, 'ckDm/new': { upAt: now - 364 * DAY },
      'ckDm/p': { upAt: now, imgN: 3, imgKB: 9 }, 'ckDm/p/m/1': { t: '', img, at: now - 91 * DAY }, 'ckDm/p/m/2': { t: 'ことば', img, at: now - 91 * DAY }, 'ckDm/p/m/3': { t: '', img, at: now - 89 * DAY },
      'ckApply/w1': { st: 'wait', at: now - 31 * DAY }, 'ckApply/n1': { st: 'ng', at: now - 31 * DAY }, 'ckApply/w2': { st: 'wait', at: now - 29 * DAY }, 'ckApply/d1': { st: 'done', at: now - 99 * DAY } };
    const r = await G.expire(fakeDb(S), now, DEL);
    c('1年たった相談は消える・まだの相談と対応待ちの報告は残る', !S['ckDm/old'] && !S['ckDm/old/m/1'] && !!S['ckDm/new'] && !!S['ckDm/oldRep']);
    c('90日たった写真だけ消える・文は残る', !S['ckDm/p/m/1'].img && /消えました/.test(S['ckDm/p/m/1'].t) && !S['ckDm/p/m/2'].img && S['ckDm/p/m/2'].t === 'ことば' && S['ckDm/p/m/3'].img === img);
    c('残った写真の数と、いちばん古い写真の時刻を入れる', S['ckDm/p'].imgN === 1 && S['ckDm/p'].imgKB === 3 && S['ckDm/p'].imgAt === now - 89 * DAY, JSON.stringify(S['ckDm/p']));
    c('受付されなかった申し込みは30日で消える・登録済みは残る', !S['ckApply/w1'] && !S['ckApply/n1'] && !!S['ckApply/w2'] && !!S['ckApply/d1'] && r.apply === 2);
    await G.expire(fakeDb(S), now + 2 * DAY, DEL);
    c('2日後に、残りの写真も消えて 0 枚になる', !S['ckDm/p/m/3'].img && S['ckDm/p'].imgN === 0);
  }
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

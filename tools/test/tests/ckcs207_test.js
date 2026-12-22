// 受付 v207：お客さんのアプリの「相談」が出たり消えたりする件（Slack T-008）（架空データ）
//   ① 設定の読み込みが失敗しても、前に読んだ設定で「相談」を出す
//   ② 前の設定がなくて失敗した時は、4秒あけて読み直して出す
//   ③ 「INVITATION を試すメンバー」（un.{ユニオン}.nos）が招待したお客さんにも出す（番号を1人ずつ入れなくてよい）
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const TA = '0123456789abcdef0123456789abcdef', UA = 'u17620000000001';
const data = (un, card) => ({ ['cards/' + TA]: Object.assign({ kind: 'user', no: UA, name: '見本 はなこ', union: 'MIHON', active: true, visits: 1 }, card || {}), ['cardClaims/' + UA]: { t: TA },
  ['ckBind/' + TA]: { uids: ['dev-1'], by: 'self', at: 1 }, 'checkinConfig/beauty': { un: { MIHON: un } } });
const cacheOld = (g) => `try{ localStorage.setItem('bci_cs_cfg', JSON.stringify({ at: Date.now() - 120 * 60000, g: ${JSON.stringify(g)} })); }catch(e){}`;
const fail = (n) => `window.__FBGETFAIL = { re: /checkinConfig\\/beauty/, n: ${n} };`;
(async () => {
  const b = await P.browser();
  const shown = (o) => o.ev(`!document.getElementById('uaSegCs').hidden`);
  // ①
  let o = await P.open(b, { hash: '#c=' + TA, data: data({ cs: 'all' }), init: cacheOld({ open: false, nos: [], un: { MIHON: { cs: 'all' } } }) + fail(5) + 'window.__FBANON = "dev-1";', wait: 2800 });
  c('① 読み込みが失敗しても、前に読んだ設定で「相談」が出る', await shown(o));
  c('エラーなし', !o.errs.length, o.errs.join(' / '));
  await o.ctx.close();
  // ②
  o = await P.open(b, { hash: '#c=' + TA, data: data({ cs: 'all' }), init: fail(1) + 'window.__FBANON = "dev-1";', wait: 1500 });
  c('② 前の設定がなく、はじめの読み込みが失敗：まだ出ない', !(await shown(o)));
  await o.wt(5000);
  c('② 4秒あけて読み直して「相談」が出る', await shown(o));
  await o.ctx.close();
  // ③
  o = await P.open(b, { hash: '#c=' + TA, data: data({ cs: 'test', nos: ['MIHON002'], csNos: [] }, { referrerNo: 'MIHON002' }), init: 'window.__FBANON = "dev-1";', wait: 2800 });
  c('③ 試すメンバーが招待したお客さんには「相談」が出る', await shown(o));
  await o.ctx.close();
  o = await P.open(b, { hash: '#c=' + TA, data: data({ cs: 'test', nos: ['MIHON002'], csNos: [] }, { referrerNo: 'MIHON009' }), init: 'window.__FBANON = "dev-1";', wait: 2800 });
  c('③ 試すメンバー以外が招待したお客さんには出ない', !(await shown(o)));
  await o.ctx.close();
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

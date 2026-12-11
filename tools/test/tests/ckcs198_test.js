// 受付 v198：相談を出す設定（checkinConfig/beauty の csOpen・csNos）を、お客さんのアプリがどれだけ覚えるか（架空データ）
//   自分の番号がまだ入っていない時：1分で読み直す（オーナーが足したら、開き直すとすぐ出る）
//   もう出ている人：30分覚える（読む回数をふやさない）
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const TA = '0123456789abcdef0123456789abcdef', UA = 'u17620000000001';
const data = (nos) => ({ ['cards/' + TA]: { kind: 'user', no: UA, name: '見本 はなこ', union: 'REVE', active: true, visits: 1 }, ['cardClaims/' + UA]: { t: TA },
  ['ckBind/' + TA]: { uids: ['dev-1'], by: 'self', at: 1 }, 'checkinConfig/beauty': { csNos: nos } });
const cache = (nos, min) => `try{ localStorage.setItem('bci_cs_cfg', JSON.stringify({ at: Date.now() - ${min} * 60000, g: { open: false, nos: ${JSON.stringify(nos)} } })); }catch(e){}`;
(async () => {
  const b = await P.browser();
  const shown = (o) => o.ev(`!document.getElementById('uaSegCs').hidden`);
  let o = await P.open(b, { hash: '#c=' + TA, data: data([UA]), init: cache([], 0.5) + 'window.__FBANON = "dev-1";', wait: 2800 });
  c('まだ出ていない設定を覚えて30秒：まだ前のまま（出ない）', !(await shown(o)));
  await o.ctx.close();
  o = await P.open(b, { hash: '#c=' + TA, data: data([UA]), init: cache([], 2) + 'window.__FBANON = "dev-1";', wait: 2800 });
  c('まだ出ていない設定を覚えて2分：読み直して「相談」が出る', await shown(o));
  c('エラーなし', !o.errs.length, o.errs.join(' / '));
  await o.ctx.close();
  o = await P.open(b, { hash: '#c=' + TA, data: data([]), init: cache([UA], 20) + 'window.__FBANON = "dev-1";', wait: 2800 });
  c('もう出ている人は、20分たっても読み直さない（読む回数をふやさない）', await shown(o));
  await o.ctx.close();
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

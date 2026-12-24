// 受付 v209：オーナーが受付で足したユニオンは、NAVIGATOR の登録の選択肢（appConfig/unions）にも入る（架空データ）
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
(async () => {
  const b = await P.browser();
  try {
    const o = await P.open(b, { hash: '', evalHook: true, data: { 'appConfig/unions': { list: [{ name: '見本A', upbd: '見本 一郎' }], names: ['見本A'] } }, wait: 2000 });
    const add = (n) => o.ev(`window.__ckEval("isOwner = function(){ return true; }; ckUnionListAdd('${n}')").then(function(){ return firebase.firestore().collection('appConfig').doc('unions').get(); }).then(function(d){ return d.data(); })`);
    const d1 = await add('見本B');
    c('足したユニオンが list と names に入る（前の物とUPBDは残る）', d1.names.join() === '見本A,見本B' && d1.list[0].upbd === '見本 一郎' && d1.list[1].name === '見本B', JSON.stringify(d1));
    const d2 = await add('見本B');
    c('もうある時は2つにしない', d2.names.join() === '見本A,見本B');
    const d3 = await o.ev(`window.__ckEval("isOwner = function(){ return false; }; ckUnionListAdd('見本C')").then(function(){ return firebase.firestore().collection('appConfig').doc('unions').get(); }).then(function(d){ return d.data().names.join(); })`);
    c('オーナー以外は変えない', d3 === '見本A,見本B', d3);
    c('ページのエラーなし', o.errs.length === 0, JSON.stringify(o.errs));
  } finally { await b.close(); }
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + e); process.exit(1); });

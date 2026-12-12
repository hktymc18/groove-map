// 受付 v198：ダークモードのお客さんの相談のやりとりで、スタッフの吹き出しが見える（前は白地に白い文字で見えなかった）。架空データ
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const TA = '0123456789abcdef0123456789abcdef', UA = 'u17620000000001', now = Date.now();
const lum = (rgb) => { const m = rgb.match(/\d+(\.\d+)?/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
(async () => {
  const b = await P.browser();
  for (const dark of [true, false]) {
    const data = { ['cards/' + TA]: { kind: 'user', no: UA, name: '見本 はなこ', union: 'REVE', active: true, visits: 1 }, ['cardClaims/' + UA]: { t: TA }, ['ckBind/' + TA]: { uids: ['dev-1'], by: 'self', at: 1 }, 'checkinConfig/beauty': { csNos: [UA] },
      'ckCs/REVE/s/st1': { name: '見本 りな', tags: ['skin'], bio: '', off: false, ord: 1 },
      'ckDm/t9': { tk: TA, un: 'REVE', cno: UA, cname: '見本 はなこ', sUid: 'st1', sName: '見本 りな', topic: 'skin', st: 'open', last: { by: 's', t: 'x', at: now }, uRead: now, sRead: now, byStaff: false, at: 1, upAt: now },
      'ckDm/t9/m/a': { by: 's', uid: 'st1', t: 'クリームを重ねてみてね', at: '2026-12-10T10:00:00Z' } };
    const o = await P.open(b, { dark, hash: '#c=' + TA, data, wait: 2800, init: 'window.__FBANON = "dev-1";' });
    await o.page.addStyleTag({ content: '#toast,#gxHint{display:none!important}' });
    await o.page.click('#uaTabs [data-tab="friends"]'); await o.wt(200);
    await o.page.click('#uaSegCs'); await o.wt(400);
    await o.ev(`(document.querySelector('#csArea [data-th]') || document.querySelector('#csArea .cs-row')).click()`); await o.wt(700);
    const st = JSON.parse(await o.ev(`(function(){ var e = document.querySelector('#csChat .cs-msg.you'), s = getComputedStyle(e); return JSON.stringify([s.backgroundColor, s.color]); })()`));
    const d = Math.abs(lum(st[0]) - lum(st[1]));
    c((dark ? 'ダーク' : 'ライト') + '：スタッフの吹き出しの文字と地の明るさに十分な差がある', d > 0.45, JSON.stringify(st) + ' ' + d.toFixed(2));
    await o.ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

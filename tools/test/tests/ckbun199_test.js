// 受付 v199：ユニオンごとの Beauty（checkinConfig/beauty.un）。架空データ
//   ① Beauty を使う：そのユニオンの DAY HOST は、確認メンバーでなくても「💜 Beauty」を使える（オフなら使えない）
//   ② INVITATION を全員に：番号が一覧に無くても、そのユニオンの会員証に出る
//   ③ 相談を全員に：そのユニオンのお客さんに「相談」が出る（ほかのユニオンには出ない）
//   ④ オーナーの表：ユニオンごとにチェックして保存
const path = require('path');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const user = (name, un) => ({ name, union: un, unionSelectedV2: true, status: 'active', email: name.length + '@example.com', privacy: { ver: '2026-10', at: '2026-10-01T00:00:00Z' } });
const TM = '0123456789abcdef0123456789abcdef', TU = 'abcdefabcdefabcdefabcdefabcdef12';
(async () => {
  const b = await P.browser();
  const tabOn = `!document.querySelector('nav button[data-pane="pBeauty"]').classList.contains('hide')`;
  // ①
  for (const on of [true, false]) {
    const data = { 'checkinUnions/ANTARES': { name: 'ANTARES', dayStaff: ['h2'] }, 'users/h2': user('見本 に', 'ANTARES'), 'checkinConfig/beauty': { testers: [], un: { ANTARES: { on } } } };
    const o = await P.open(b, { uid: 'h2', data, wait: 2600 });
    c('① ANTARES が「Beauty を使う」' + (on ? 'オン' : 'オフ') + '：DAY HOST（確認メンバーでない）に「💜 Beauty」が' + (on ? '出る' : '出ない'), (await o.ev(tabOn)) === on);
    c('エラーなし', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  // ②
  for (const inv of ['all', 'test']) {
    const o = await P.open(b, { hash: '#c=' + TM, data: { ['cards/' + TM]: { no: 'AN0007', name: '見本 なな', union: 'ANTARES', active: true }, 'checkinConfig/beauty': { cardNos: [], un: { ANTARES: { inv } } } }, wait: 2400 });
    c('② INVITATION ' + (inv === 'all' ? '「全員に」：番号が無くても出る' : '「試す人だけ」：番号が無いと出ない'), /INVITATION/.test(await o.ev(`document.getElementById('uiArea').innerText`)) === (inv === 'all'));
    await o.ctx.close();
  }
  // ③
  for (const [un, want] of [['ANTARES', true], ['REVE', false]]) {
    const UA = 'u17640000000009';
    const o = await P.open(b, { hash: '#c=' + TU, data: { ['cards/' + TU]: { kind: 'user', no: UA, name: '見本 はなこ', union: un, active: true, visits: 1 }, ['cardClaims/' + UA]: { t: TU },
      'checkinConfig/beauty': { csNos: [], un: { ANTARES: { cs: 'all' } } } }, wait: 2800, init: 'window.__FBANON = "dev-1";' });
    c('③ 相談を全員に（ANTARES）：' + un + ' のお客さんには「相談」が' + (want ? '出る' : '出ない'), (await o.ev(`!document.getElementById('uaSegCs').hidden`)) === want);
    c('③ ' + un + '：相談が出る人だけ端末をひもづける', (await o.ev(`!!window.__FBDATA['ckBind/${TU}']`)) === want);
    await o.ctx.close();
  }
  // ④
  {
    const OWN = 'j2DPDAccCygHmR9i5K3bTvHnH0V2';
    const data = { 'checkinUnions/ANTARES': { name: 'ANTARES' }, 'checkinUnions/REVE': { name: 'REVE' }, 'checkinConfig/beauty': { testers: [], csOpen: true, instant: true, csNos: ['u1'] } };
    const o = await P.open(b, { data, wait: 2600 });
    await o.page.addStyleTag({ content: '#toast,#rnPopOv,#gxHint{display:none!important}' });
    await o.ev(`document.getElementById('btnBeautyUn').onclick()`); await o.wt(600);
    const rows = await o.ev(`[].map.call(document.querySelectorAll('.bun-t tbody th'), function(t){ return t.textContent; })`);
    c('④ 表に全部のユニオン', rows.indexOf('ANTARES') >= 0 && rows.indexOf('REVE') >= 0, JSON.stringify(rows));
    const iR = rows.indexOf('REVE'), iA = rows.indexOf('ANTARES');
    c('④ 前の決め方を始めの値に（REVE の相談は全員・すぐカードは全体のスイッチ）', await o.ev(`document.getElementById('bun_${iR}_cs').checked && document.getElementById('bun_${iR}_instant').checked && !document.getElementById('bun_${iA}_cs').checked`));
    await o.ev(`document.getElementById('bun_${iA}_on').click(); document.getElementById('bun_${iA}_inv').click();`);
    await o.page.locator('.modal').screenshot({ path: OUT + '/ckbun199_table.png' });
    await o.ev(`document.getElementById('bunGo').click()`); await o.wt(500);
    const d = JSON.parse(await o.ev(`JSON.stringify(window.__FBDATA['checkinConfig/beauty'])`));
    c('④ 保存：ユニオンごとに入る・前の csOpen はやめる・試す番号は残る', d.un.ANTARES.on === true && d.un.ANTARES.inv === 'all' && d.un.ANTARES.cs === 'test' && d.un.REVE.cs === 'all' && d.un.REVE.instant === true && d.csOpen === false && d.csNos.join() === 'u1', JSON.stringify(d));
    c('エラーなし（オーナー）', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

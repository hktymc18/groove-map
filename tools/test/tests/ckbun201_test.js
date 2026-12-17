// 受付 v201：ユニオン管理者・リーダーが、自分のユニオンの Beauty の設定を変える（架空データ）
//   ① リーダー：#beauty の「設定」に「GRANT の Beauty の設定」・名簿から試すメンバーを選んで保存（ほかのユニオンは変えない）
//   ② 一般メンバー：設定の箱は出ない
//   ③ 会員証：ユニオンの「試すメンバー」（un.GRANT.nos）に入っていれば INVITATION が出る
//   ④ お客さん：ユニオンの「相談を試すお客さん」（un.GRANT.csNos）に入っていれば「相談」が出る
const path = require('path');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const user = (name) => ({ name, union: 'GRANT', unionSelectedV2: true, status: 'active', email: name.length + '@example.com', privacy: { ver: '2026-10', at: '2026-10-01T00:00:00Z' } });
const TM = '0123456789abcdef0123456789abcdef', TU = 'abcdefabcdefabcdefabcdefabcdef12', UA = 'U17640000000009';
const base = () => ({ 'checkinUnions/GRANT': { name: 'GRANT', leaders: ['ld1'] }, 'checkinUnions/REVE': { name: 'REVE' },
  'checkinConfig/beauty': { testers: [], cardNos: ['RV0001'], un: { GRANT: { on: true, inv: 'test', cs: 'test', instant: true }, REVE: { on: true, inv: 'all', cs: 'all', instant: true } } },
  'users/ld1': user('見本 けい'), 'users/mem1': user('見本 めむ'),
  'checkinMembers/GR0012': { no: 'GR0012', name: '見本 いちに', union: 'GRANT' }, 'checkinMembers/GR0034': { no: 'GR0034', name: '見本 さんよ', union: 'GRANT' },
  ['checkinUsers/' + UA]: { name: 'テスト 山田', union: 'GRANT', cardToken: TU } });
(async () => {
  const b = await P.browser();
  const open = async (uid) => { const o = await P.open(b, { uid, hash: '#beauty', data: base(), wait: 2800 }); await o.page.addStyleTag({ content: '#toast,#rnPopOv,#gxHint{display:none!important}' }); await o.wt(600); return o; };
  {
    const o = await open('ld1');
    await o.ev(`document.querySelector('#byTabs [data-byt="set"]').click()`); await o.wt(400);
    const t = await o.ev(`document.getElementById('btJn').hidden ? '' : document.getElementById('btJn').innerText`);
    c('① リーダー：「設定」に GRANT の Beauty の設定', /GRANT の Beauty の設定/.test(t), t);
    c('① リーダーには「全部のユニオン（オーナー）」は出ない', !(await o.ev(`!!document.getElementById('btBunGo')`)));
    await o.page.screenshot({ path: OUT + '/ckbun201_set.png' });
    await o.ev(`document.getElementById('btBunOne').click()`); await o.wt(700);
    c('① 設定の画面：今の値（Beauty を使う＝オン・INVITATION を全員に＝オフ）', await o.ev(`document.getElementById('bun1_on').checked && !document.getElementById('bun1_inv').checked`));
    await o.ev(`document.getElementById('bun1MemGo').click()`); await o.wt(600);
    const L = await o.ev(`document.getElementById('bun1MemL').innerText`);
    c('① 名簿から選ぶ：GRANT のメンバーと会員番号', /見本 いちに/.test(L) && /GR0012/.test(L), L);
    await o.ev(`document.querySelector('#bun1MemL [data-no="GR0012"]').click()`);
    c('① チェックすると番号が入る', /GR0012/.test(await o.ev(`document.getElementById('bun1Nos').value`)));
    await o.ev(`document.getElementById('bun1UsrGo').click()`); await o.wt(600);
    await o.ev(`document.querySelector('#bun1UsrL [data-no="${UA}"]').click()`);
    await o.ev(`document.getElementById('bun1_cs').click()`); await o.ev(`document.getElementById('bun1_cs').click()`);
    await o.page.locator('.modal').screenshot({ path: OUT + '/ckbun201_modal.png' });
    await o.ev(`document.getElementById('bun1Go').click()`); await o.wt(600);
    const d = JSON.parse(await o.ev(`JSON.stringify(window.__FBDATA['checkinConfig/beauty'])`));
    c('① 保存：GRANT に試す人が入る・eu＝GRANT', d.un.GRANT.nos.join() === 'GR0012' && d.un.GRANT.csNos.join() === UA && d.un.GRANT.on === true && d.un.GRANT.cs === 'test' && d.eu === 'GRANT', JSON.stringify(d.un.GRANT) + d.eu);
    c('① ほかのユニオン・全体の設定は変えない', JSON.stringify(d.un.REVE) === JSON.stringify(base()['checkinConfig/beauty'].un.REVE) && d.cardNos.join() === 'RV0001');
    c('エラーなし（リーダー）', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  {
    const o = await open('mem1');
    c('② 一般メンバー：設定の箱は出ない', await o.ev(`!document.getElementById('btJn') || document.getElementById('btJn').hidden || !document.getElementById('btJn').innerHTML`));
    await o.ctx.close();
  }
  for (const [nos, want] of [[['gr0007'], true], [[], false]]) {
    const o = await P.open(b, { hash: '#c=' + TM, data: { ['cards/' + TM]: { no: 'GR0007', name: '見本 なな', union: 'GRANT', active: true }, 'checkinConfig/beauty': { cardNos: [], un: { GRANT: { inv: 'test', nos } } } }, wait: 2400 });
    c('③ 会員証：GRANT の試すメンバーに' + (want ? '入っている → INVITATION が出る' : '入っていない → 出ない'), /INVITATION/.test(await o.ev(`document.getElementById('uiArea').innerText`)) === want);
    await o.ctx.close();
  }
  for (const [csNos, want] of [[[UA], true], [[], false]]) {
    const o = await P.open(b, { hash: '#c=' + TU, data: { ['cards/' + TU]: { kind: 'user', no: UA, name: 'テスト 山田', union: 'GRANT', active: true, visits: 1 }, ['cardClaims/' + UA]: { t: TU },
      'checkinConfig/beauty': { csNos: [], un: { GRANT: { cs: 'test', csNos } } } }, wait: 2800, init: 'window.__FBANON = "dev-1";' });
    c('④ お客さん：GRANT の相談を試すお客さんに' + (want ? '入っている → 「相談」が出る' : '入っていない → 出ない'), (await o.ev(`!document.getElementById('uaSegCs').hidden`)) === want);
    await o.ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

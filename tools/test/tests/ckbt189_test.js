// 受付 v189：確認メンバーにチェックした人の会員証に、自動で「INVITATION」（架空データ）
//   確認メンバーの画面：受付と紐付いた人は会員番号が出る（ない人は「番号なし」）。保存すると、チェックした人の番号を
//   「INVITATION を出す会員番号」に足す・チェックを外した人の番号は外す。手で入れた番号は残す
//   会員証：自分の番号が覚えている一覧に入っていない時は、10分たったら読み直す（入っている時は6時間）
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OWN = 'j2DPDAccCygHmR9i5K3bTvHnH0V2';
const user = (name, x) => Object.assign({ name, union: 'GRANT', unionSelectedV2: true, status: 'active', email: name.length + '@example.com', privacy: { ver: '2026-10', at: '2026-10-01T00:00:00Z' } }, x || {});
(async () => {
  const b = await P.browser();
  {
    const data = { 'checkinUnions/GRANT': { name: 'GRANT', unionAdmins: [OWN] }, 'checkinConfig/beauty': { testers: ['m1', 'm3'], cardNos: ['ZZ0001', 'GR0009'] },
      'users/m1': user('見本 いち', { ckNo: 'gr0007' }), 'users/m3': user('見本 さん') };
    const { ctx, ev, wt, errs } = await P.open(b, { data });
    await ev(`document.getElementById('btnBeautyTesters').onclick()`); await wt(600);
    const t = await ev(`document.getElementById('caList').innerText`);
    c('受付と紐付いた人は会員番号・紐付いていない人は「番号なし」', /見本 いち[\s\S]*GR0007/.test(t) && /見本 さん[\s\S]*番号なし/.test(t), t);
    await ev(`document.getElementById('caSave').click()`); await wt(400);
    const n1 = await ev(`window.__FBDATA['checkinConfig/beauty'].cardNos.join()`);
    c('保存すると、チェックした人の番号が自動で入る（手で入れた番号も残る）', n1 === 'ZZ0001,GR0009,GR0007', n1);
    await ev(`document.getElementById('btnBeautyTesters').onclick()`); await wt(600);
    await ev(`(function(){ var L = document.querySelectorAll('#caList input[type=checkbox]'); L[0].click(); })()`);
    await ev(`document.getElementById('caSave').click()`); await wt(400);
    const n2 = await ev(`window.__FBDATA['checkinConfig/beauty'].cardNos.join()`), ts = await ev(`window.__FBDATA['checkinConfig/beauty'].testers.join()`);
    c('チェックを外すと、その人の番号も外れる', n2 === 'ZZ0001,GR0009' && ts === 'm3', n2 + ' / ' + ts);
    c('エラーなし（確認メンバー）', !errs.length, errs.join(' / '));
    await ctx.close();
  }
  {
    const tm = '0123456789abcdef0123456789abcdef';
    const data = { ['cards/' + tm]: { no: 'RV0020', name: '見本 はづき', union: 'REVE', active: true }, 'checkinConfig/beauty': { testers: [], cardNos: ['RV0020'] } };
    const old = (min) => `try{ localStorage.setItem('bci_bty_nos', JSON.stringify({ nos: [], at: Date.now() - ${min} * 60000 })); }catch(e){}`;
    const o1 = await P.open(b, { hash: '#c=' + tm, data, init: old(5), wait: 2000 });
    c('覚えてから5分：まだ前の一覧（INVITATION は出ない）', (await o1.ev(`document.getElementById('uiArea').innerHTML`)) === '');
    await o1.ctx.close();
    const o2 = await P.open(b, { hash: '#c=' + tm, data, init: old(11), wait: 2000 });
    c('自分の番号が入っていない一覧を覚えて10分をこえたら、読み直して INVITATION が出る', /INVITATION/.test(await o2.ev(`document.getElementById('uiArea').innerText`)));
    c('エラーなし（会員証）', !o2.errs.length, o2.errs.join(' / '));
    await o2.ctx.close();
    const o3 = await P.open(b, { hash: '#c=' + tm, data: Object.assign({}, data, { 'checkinConfig/beauty': { cardNos: [] } }),
      init: `try{ localStorage.setItem('bci_bty_nos', JSON.stringify({ nos: ['RV0020'], at: Date.now() - 60 * 60000 })); }catch(e){}`, wait: 2000 });
    c('自分の番号が入っている時は、6時間は読み直さない（読む回数をふやさない）', /INVITATION/.test(await o3.ev(`document.getElementById('uiArea').innerText`)));
    await o3.ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

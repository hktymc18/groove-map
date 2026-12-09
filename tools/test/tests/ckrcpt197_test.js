// 受付 v197：イベントの「🧾 領収書の発行状況」。合同イベントで、ほかのユニオンの人（名簿は読めない・cardClaims だけ）にも
//   まとめて発行できる／出せない理由を出す／発行済みは書き直さない／発行者名が無い時は止める。架空データ・Firebase はスタブ
const path = require('path');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const pad = (n) => (n < 10 ? '0' : '') + n;
const d0 = new Date(), TODAY = d0.getFullYear() + '-' + pad(d0.getMonth() + 1) + '-' + pad(d0.getDate());
const st = (ev, p) => ev(`JSON.parse(JSON.stringify(window.__FBDATA[${JSON.stringify(p)}] || null))`);
const A = (no, x) => Object.assign({ no, name: '見本 ' + no, union: 'ANTARES', fee: 3000, paid: true }, x || {});
const data = (issuer) => ({
  'checkinUnions/REVE': { name: 'REVE', unionAdmins: ['ra'], admins: [], issuer: issuer === undefined ? 'REVE' : issuer, noPrefix: 'RV' },
  'checkinUnions/ANTARES': { name: 'ANTARES', unionAdmins: ['aa'], admins: [], issuer: 'ANTARES', noPrefix: 'AN' },
  'users/ra': { name: '見本 主催', union: 'REVE', status: 'active', unionSelectedV2: true },
  'checkinEvents/e1': { name: 'SEEDトレ', date: TODAY, month: TODAY.slice(0, 7), unions: ['REVE', 'ANTARES'], hostUnion: 'REVE', recClosed: true },
  'checkinEvents/e1/attendance/RV0001': { no: 'RV0001', name: '見本 レーブ', union: 'REVE', fee: 3000, paid: true, cardToken: 'tR1' },
  'cards/tR1': { no: 'RV0001', name: '見本 レーブ', union: 'REVE', rcpt_e1: { d: TODAY, ev: 'SEEDトレ', amt: 3000, by: 'REVE', at: 111 } },
  'checkinEvents/e1/attendance/AN0001': A('AN0001', { payMethod: 'paypay' }),        // 名簿は読めない → cardClaims で見つける
  'cardClaims/AN0001': { t: 'tA1' }, 'cards/tA1': { no: 'AN0001', name: '見本 AN0001', union: 'ANTARES' },
  'checkinEvents/e1/attendance/AN0002': A('AN0002', { fee: 0 }),
  'checkinEvents/e1/attendance/AN0003': A('AN0003', { paid: false }),
  'checkinEvents/e1/attendance/g123': { name: '見本 ゲスト', union: 'ANTARES', fee: 3000, paid: true, guest: true },
  'checkinEvents/e1/attendance/AN0004': A('AN0004', { status: 'pending', method: 'online' }),
  'checkinEvents/e1/attendance/AN0005': A('AN0005', { rcptNone: true }),
  'checkinEvents/e1/attendance/AN0006': A('AN0006'),                                  // 会員証が無い
  'checkinMembers/RV0001': { no: 'RV0001', name: '見本 レーブ', union: 'REVE', cardToken: 'tR1' },
});
const openEv = async (ev, wt) => {
  await ev(`(function(){ var x=document.getElementById('gxHintOk'); if(x) x.click(); })()`);
  await ev(`document.querySelector('nav button[data-pane="pEvents"]').click()`); await wt(1200);
};
(async () => {
  const b = await P.browser();
  {
    const { page, ev, wt, errs, ctx } = await P.open(b, { uid: 'ra', data: data(), vw: 390, vh: 844, wait: 2000 });
    await openEv(ev, wt);
    c('イベントに「🧾 領収書」ボタン', await ev(`!!document.querySelector('#evList button[data-a="rcpt"][data-id="e1"]')`));
    await ev(`document.querySelector('#evList button[data-a="rcpt"][data-id="e1"]').click()`); await wt(1500);
    const t = await ev(`document.getElementById('rcBox').innerText`);
    c('まとめ：発行済み1人・未発行で出せる1人・出せない6人', /発行済み 1人・未発行で出せる 1人・出せない 6人/.test(t), t.slice(0, 300));
    const rows = JSON.parse(await ev(`JSON.stringify([].map.call(document.querySelectorAll('#rcBox .rc-t tbody tr'), function(r){ return r.cells[0].innerText.trim() + '|' + r.cells[2].innerText.trim(); }))`));
    const has = (s) => rows.indexOf(s) >= 0;
    c('ほかのユニオンの人（名簿は読めない）は cardClaims で見つけて「未発行」', has('見本 AN0001|未発行'), JSON.stringify(rows));
    c('出せない理由：0円・未徴収・ゲスト・申請中・領収書なし・会員証なし', has('見本 AN0002|0円・徴収なし') && has('見本 AN0003|未徴収') && has('見本 ゲスト|ゲスト（会員証なし）。その場QRで渡す')
      && has('見本 AN0004|オンラインの申請中・却下') && has('見本 AN0005|「領収書なし」にした') && has('見本 AN0006|会員証が見つからない'), JSON.stringify(rows));
    c('主催の人は「✓ 発行済み」', has('見本 レーブ|✓ 発行済み'), JSON.stringify(rows));
    await page.screenshot({ path: OUT + '/ckrcpt197.png', fullPage: true });
    c('ボタン「未発行の人に発行する（1人）」', (await ev(`document.getElementById('rcGo').textContent`)) === '未発行の人に発行する（1人）');
    await ev(`document.getElementById('rcGo').click()`); await wt(1500);
    const a1 = await st(ev, 'cards/tA1'), r1 = await st(ev, 'cards/tR1');
    c('発行：ほかのユニオンの人の会員証に、主催の発行者名・金額・受領方法で入る', a1.rcpt_e1 && a1.rcpt_e1.amt === 3000 && a1.rcpt_e1.by === 'REVE' && a1.rcpt_e1.pm === 'PayPay' && a1.rcpt_e1.no === 'AN0001', JSON.stringify(a1));
    c('発行済みの人は書き直さない', r1.rcpt_e1.at === 111);
    c('出せない人には書かない', !(await st(ev, 'cards/tX')));
    c('発行したあと、もう一度確かめると未発行 0人', /未発行で出せる 0人/.test(await ev(`document.getElementById('rcBox').innerText`)) && await ev(`document.getElementById('rcGo').classList.contains('hide')`));
    c('エラーなし', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  // 発行者名が無い時は止める
  {
    const { ev, wt, ctx } = await P.open(b, { uid: 'ra', data: data(''), vw: 390, vh: 844, wait: 2000 });
    await openEv(ev, wt);
    await ev(`document.querySelector('#evList button[data-a="rcpt"][data-id="e1"]').click()`); await wt(1500);
    c('発行者名が無い時は理由を出して、ボタンを出さない', /発行者名が未設定/.test(await ev(`document.getElementById('rcBox').innerText`)) && await ev(`document.getElementById('rcGo').classList.contains('hide')`));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

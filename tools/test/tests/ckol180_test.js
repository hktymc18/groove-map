// 受付 v180：OL を受け付けている人の会員証から鍵（olKey）が消えて「OLチェックアウトQRを出す」が出なかった不具合。
//   名簿の編集→保存・発行し直しで消えない／設定タブを開くと消えた鍵を直す。架空データ・Firebase はスタブ
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const data = () => ({
  'checkinUnions/GRANT': { name: 'GRANT', unionAdmins: ['ua1'], admins: [], leaders: [], trainers: [], noPrefix: 'GR', area: '福岡', issuer: 'GRANT' },
  'users/ua1': { name: '見本 管理', union: 'GRANT', status: 'active', unionSelectedV2: true },
  // 見本 二郎：OL 受付中・会員証に鍵あり・タイトルとバッジつき
  'checkinMembers/GR0002': { no: 'GR0002', name: '見本 二郎', union: 'GRANT', group: '見本', cardToken: 'tok2', olKey: 'olk2', cardTitle: 'RUBY', badges: ['MC'], grade: 'BR' },
  'cards/tok2': { no: 'GR0002', name: '見本 二郎', union: 'GRANT', group: '見本', olKey: 'olk2', cardTitle: 'RUBY', badges: ['MC'], grade: 'BR' },
  'olHosts/olk2': { no: 'GR0002', union: 'GRANT', on: true, count: 3 },
  // 見本 三郎：OL 受付中なのに会員証の鍵が消えている（今の本番の状態）
  'checkinMembers/GR0003': { no: 'GR0003', name: '見本 三郎', union: 'GRANT', group: '見本', cardToken: 'tok3', olKey: 'olk3' },
  'cards/tok3': { no: 'GR0003', name: '見本 三郎', union: 'GRANT', group: '見本', olKey: '' },
  'olHosts/olk3': { no: 'GR0003', union: 'GRANT', on: true, count: 0 },
  // 見本 四郎：OL を止めている（鍵は直さない）
  'checkinMembers/GR0004': { no: 'GR0004', name: '見本 四郎', union: 'GRANT', group: '見本', cardToken: 'tok4', olKey: 'olk4' },
  'cards/tok4': { no: 'GR0004', name: '見本 四郎', union: 'GRANT', group: '見本', olKey: '' },
  'olHosts/olk4': { no: 'GR0004', union: 'GRANT', on: false, count: 0 },
});
const st = (ev, p) => ev(`JSON.parse(JSON.stringify(window.__FBDATA[${JSON.stringify(p)}] || null))`);
(async () => {
  const b = await P.browser();
  {
    const { ev, wt, errs, ctx } = await P.open(b, { data: data(), uid: 'ua1', vw: 390, vh: 844, wait: 2000 });
    await ev(`(function(){ var x=document.getElementById('gxHintOk'); if(x) x.click(); })()`);
    await ev(`document.querySelector('nav button[data-pane="pRoster"]').click()`); await wt(400);
    await ev(`(function(){ var s=document.getElementById('rosterUnionSel'); s.value='GRANT'; s.dispatchEvent(new Event('change')); })()`); await wt(800);
    // 名簿で 見本 二郎 を編集（系列を変える）→ 保存
    await ev(`document.querySelector('#rosterBody button[data-a="edit"][data-no="GR0002"]').click()`); await wt(400);
    await ev(`document.getElementById('mfGroup').value='見本B'; document.getElementById('mfSave').click()`); await wt(1200);
    const c2 = await st(ev, 'cards/tok2');
    c('名簿の編集→保存：会員証は新しい系列になる', c2 && c2.group === '見本B', JSON.stringify(c2));
    c('名簿の編集→保存：OL の鍵が消えない（OLチェックアウトQRが出る）', c2 && c2.olKey === 'olk2', JSON.stringify(c2));
    c('名簿の編集→保存：タイトル・バッジも消えない', c2 && c2.cardTitle === 'RUBY' && JSON.stringify(c2.badges) === '["MC"]' && c2.grade === 'BR', JSON.stringify(c2));
    // 設定タブを開くと、鍵が消えた人を直す
    await ev(`document.querySelector('nav button[data-pane="pSet"]').click()`); await wt(400);
    await ev(`(function(){ var s=document.getElementById('setUnionSel'); s.value='GRANT'; s.dispatchEvent(new Event('change')); })()`); await wt(1500);
    const c3 = await st(ev, 'cards/tok3'), c4 = await st(ev, 'cards/tok4');
    c('設定タブ：OL 受付中で鍵が消えていた会員証を直す', c3 && c3.olKey === 'olk3', JSON.stringify(c3));
    c('設定タブ：OL を止めている人の会員証は触らない', c4 && c4.olKey === '', JSON.stringify(c4));
    const top = await ev(`document.getElementById('setBody').innerText`);
    c('v181 体制チェック：OL 受付中の行に結果が残る', /OL 受付中 2人・全員の会員証に QR が出ます/.test(top), top.slice(0, 600));
    c('エラーなし', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  // 本人の会員証：直した後は「OLチェックアウトQRを出す」が出る
  {
    const d = data(); d['cards/tok3'].olKey = 'olk3';
    const { ev, wt, ctx } = await P.open(b, { data: d, uid: null, hash: '#c=tok3', vw: 390, vh: 844, wait: 2500 });
    await ev(`(function(){ var f=document.getElementById('olFold'); if(f) f.click(); })()`); await wt(300);
    c('会員証：OLチェックアウトQRを出す ボタンが出る', await ev(`!!document.getElementById('olHostQr')`));
    await ctx.close();
  }
  {
    const { ev, wt, ctx } = await P.open(b, { data: data(), uid: null, hash: '#c=tok3', vw: 390, vh: 844, wait: 2500 });
    await ev(`(function(){ var f=document.getElementById('olFold'); if(f) f.click(); })()`); await wt(300);
    c('（直す前の状態の再現）鍵が無いとボタンが出ない', await ev(`!document.getElementById('olHostQr') && !!document.getElementById('olScanBtn')`));
    await ctx.close();
  }
  // 会員証が未発行の人がいる時は「！」で知らせる
  {
    const d = data(); delete d['checkinMembers/GR0003'].cardToken;
    const { ev, wt, ctx } = await P.open(b, { data: d, uid: 'ua1', vw: 390, vh: 844, wait: 2000 });
    await ev(`(function(){ var x=document.getElementById('gxHintOk'); if(x) x.click(); })()`);
    await ev(`document.querySelector('nav button[data-pane="pSet"]').click()`); await wt(400);
    await ev(`(function(){ var s=document.getElementById('setUnionSel'); s.value='GRANT'; s.dispatchEvent(new Event('change')); })()`); await wt(1500);
    const top = await ev(`document.getElementById('setBody').innerText`);
    c('v181 体制チェック：会員証が未発行の OL 受付中の人を知らせる', /OL 受付中 2人・会員証に QR が出ない人 1人（会員証が未発行 1人）/.test(top), top.slice(0, 600));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

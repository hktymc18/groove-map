// 受付 v190：名前を「姓」「名」（ふりがなも「せい」「めい」）に分けて入れる。保存は「姓 名」。
//   設定の体制チェック「姓と名が分かれていない人」→ 空白を入れてまとめて直す。架空データ・Firebase はスタブ
const path = require('path');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const st = (ev, p) => ev(`JSON.parse(JSON.stringify(window.__FBDATA[${JSON.stringify(p)}] || null))`);
const data = () => ({
  'users/tr1': { name: '見本 担当', union: 'GRANT', area: '福岡', status: 'active', unionSelectedV2: true },
  'users/ua1': { name: '見本 管理', union: 'GRANT', status: 'active', unionSelectedV2: true },
  'checkinUnions/GRANT': { name: 'GRANT', trainers: ['tr1'], unionAdmins: ['ua1'], admins: [], leaders: [], noPrefix: 'ZZ', area: '福岡', issuer: 'GRANT' },
  'trainerNda/tr1__2026-10-19': { uid: 'tr1' },
  'checkinMembers/ZZ0001': { no: 'ZZ0001', name: '見本 上田', union: 'GRANT', group: '見本G' },
  'checkinMembers/ZZ0002': { no: 'ZZ0002', name: '見本花子', union: 'GRANT', group: '見本G', cardToken: 'tok2' },
  'checkinMembers/ZZ0003': { no: 'ZZ0003', name: '見本一郎', union: 'GRANT', group: '見本G' },
  'cards/tok2': { no: 'ZZ0002', union: 'GRANT', name: '見本花子' },
});
(async () => {
  const b = await P.browser();
  // ① 研修生登録
  {
    const { page, ev, wt, errs, ctx } = await P.open(b, { uid: 'tr1', hash: '#trainer', data: data(), vw: 390, vh: 844, wait: 2200 });
    c('研修生登録：姓・名・せい・めい の4つの欄', await ev(`['trSei','trMei','trKSei','trKMei'].every(function(i){ return !!document.getElementById(i); }) && !document.getElementById('trName')`));
    await ev(`(function(){ var x=document.getElementById('gxHintOk'); if(x) x.click(); })()`); await wt(200);
    await page.screenshot({ path: OUT + '/ckname190_trainer.png' });
    // 姓の欄に「山田 花子」と入れると、名へ分かれる
    await ev(`(function(){ var a=document.getElementById('trSei'); a.value='見本 さくら'; a.dispatchEvent(new Event('blur')); })()`);
    c('姓の欄に「姓 名」と入れると名へ移る', await ev(`document.getElementById('trSei').value === '見本' && document.getElementById('trMei').value === 'さくら'`));
    // 名が空だと確かめる（キャンセルで止まる）
    await ev(`(function(){ document.getElementById('trSei').value='見本'; document.getElementById('trMei').value=''; document.getElementById('trRef').value='見本 上田'; var u=document.getElementById('trUp'); u.value=u.options[u.options.length-1].value; })()`);
    await ev(`window.__asked=''; window.__cf=window.confirm; window.confirm=function(m){ window.__asked=m; return false; }`);
    await ev(`document.getElementById('trGo').click()`); await wt(600);
    const asked = await ev(`window.__asked`);
    await ev(`window.confirm=window.__cf`);
    c('名が空だと「このまま登録しますか？」と確かめる（キャンセルで登録しない）', /「名」が空です/.test(asked) && !(await st(ev, 'checkinMembers/ZZ0004')), asked);
    // 分けて入れて登録
    await ev(`(function(){ document.getElementById('trSei').value='片野坂'; document.getElementById('trMei').value='雄也'; document.getElementById('trKSei').value='かたのさか'; document.getElementById('trKMei').value='ゆうや'; document.getElementById('trGo').click(); })()`); await wt(1500);
    const m4 = await st(ev, 'checkinMembers/ZZ0004');
    c('登録：氏名は「姓 名」・ふりがなも「せい めい」で保存', m4 && m4.name === '片野坂 雄也' && m4.kana === 'かたのさか ゆうや', JSON.stringify(m4));
    c('研修生登録：エラーなし', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  // ② 名簿の編集（空白なしの人を開くと、全部が姓に入る → 分けて保存）
  {
    const { page, ev, wt, errs, ctx } = await P.open(b, { uid: 'ua1', data: data(), vw: 390, vh: 844, wait: 2000 });
    await ev(`(function(){ var x=document.getElementById('gxHintOk'); if(x) x.click(); })()`);
    await ev(`document.querySelector('nav button[data-pane="pRoster"]').click()`); await wt(400);
    await ev(`(function(){ var s=document.getElementById('rosterUnionSel'); s.value='GRANT'; s.dispatchEvent(new Event('change')); })()`); await wt(800);
    await ev(`document.querySelector('#rosterBody button[data-a="edit"][data-no="ZZ0001"]').click()`); await wt(400);
    c('名簿の編集：「見本 上田」は 姓＝見本・名＝上田 で開く', await ev(`document.getElementById('mfSei').value === '見本' && document.getElementById('mfMei').value === '上田'`));
    await page.screenshot({ path: OUT + '/ckname190_member.png' });
    await ev(`document.getElementById('modalHost').innerHTML=''`);
    await ev(`document.querySelector('#rosterBody button[data-a="edit"][data-no="ZZ0003"]').click()`); await wt(400);
    c('名簿の編集：空白なしの「見本一郎」は全部が姓に入る', await ev(`document.getElementById('mfSei').value === '見本一郎' && document.getElementById('mfMei').value === ''`));
    await ev(`(function(){ document.getElementById('mfSei').value='見本'; document.getElementById('mfMei').value='一郎'; document.getElementById('mfSave').click(); })()`); await wt(1200);
    c('名簿の編集：分けて保存すると「見本 一郎」', (await st(ev, 'checkinMembers/ZZ0003')).name === '見本 一郎');
    // ③ 設定の体制チェック → 姓と名を分ける
    await ev(`document.querySelector('nav button[data-pane="pSet"]').click()`); await wt(400);
    await ev(`(function(){ var s=document.getElementById('setUnionSel'); s.value='GRANT'; s.dispatchEvent(new Event('change')); })()`); await wt(1300);
    const top = await ev(`document.getElementById('setBody').innerText`);
    c('体制チェック：姓と名が分かれていない人 1人（見本花子）', /姓と名が分かれていない人 1人/.test(top), top.slice(0, 700));
    await ev(`document.querySelector('#setBody [data-st="namefix"]').click()`); await wt(300);
    await ev(`(function(){ var i=document.querySelector('#nfList [data-nf]'); i.value='見本 花子'; i.dispatchEvent(new Event('input')); })()`);
    c('一覧：入れた空白で 姓・名 の見本が出る', /姓：見本　名：花子/.test(await ev(`document.getElementById('nfList').innerText`)) && (await ev(`document.getElementById('nfN').textContent`)) === '1');
    await page.screenshot({ path: OUT + '/ckname190_fix.png' });
    await ev(`document.getElementById('nfGo').click()`); await wt(1000);
    const m2 = await st(ev, 'checkinMembers/ZZ0002'), c2 = await st(ev, 'cards/tok2');
    c('保存：名簿と会員証の名前が「見本 花子」', m2.name === '見本 花子' && c2.name === '見本 花子', JSON.stringify([m2, c2]));
    c('保存後：体制チェックの行が消える', !/姓と名が分かれていない人/.test(await ev(`document.getElementById('setBody').innerText`)));
    c('名簿・設定：エラーなし', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

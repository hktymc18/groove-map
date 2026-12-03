// 受付 v192：連携の画面で「紐付いている・名前だけ同じ・アカウントがない」に分け、名前だけ同じ人をまとめて紐付ける。架空データ・Firebase はスタブ
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const data = {
  'checkinUnions/GRANT': { name: 'GRANT', unionAdmins: ['ua1'], admins: [], leaders: [], trainers: [], noPrefix: 'GR', area: '福岡' },
  'users/ua1': { name: '見本 管理', union: 'GRANT', status: 'active', unionSelectedV2: true, ckNo: 'GR0001' },
  'users/u2': { name: '見本 二子', union: 'GRANT', status: 'active', unionSelectedV2: true },
  'users/u3': { name: '見本 三子', union: 'GRANT', status: 'active', unionSelectedV2: true },
  'users/u6': { name: '見本 六子', union: 'GRANT', status: 'active', unionSelectedV2: true },
  'users/u6b': { name: '見本 六子', union: 'GRANT', status: 'active', unionSelectedV2: true },
  'checkinMembers/GR0001': { no: 'GR0001', name: '見本 管理', union: 'GRANT', group: '見本' },
  'checkinMembers/GR0002': { no: 'GR0002', name: '見本 二子', union: 'GRANT', group: '見本' },
  'checkinMembers/GR0003': { no: 'GR0003', name: '見本 三子', union: 'GRANT', group: '見本' },
  'checkinMembers/GR0005': { no: 'GR0005', name: '見本 五郎', union: 'GRANT', group: '見本' },
  'checkinMembers/GR0006': { no: 'GR0006', name: '見本 六子', union: 'GRANT', group: '見本' },   // 同じ名前のアカウントが2つ → 自動では決めない
};
const st = (ev, p) => ev(`JSON.parse(JSON.stringify(window.__FBDATA[${JSON.stringify(p)}] || null))`);
(async () => {
  const b = await P.browser();
  const { page, ev, wt, errs } = await P.open(b, { data, vw: 390, vh: 844, wait: 2000 });
  await ev(`(function(){ var x=document.getElementById('gxHintOk'); if(x) x.click(); })()`);
  await ev(`document.querySelector('nav button[data-pane="pSet"]').click()`); await wt(400);
  await ev(`(function(){ var s=document.getElementById('setUnionSel'); s.value='GRANT'; s.dispatchEvent(new Event('change')); })()`); await wt(900);
  const t = await ev(`document.getElementById('setBody').innerText`);
  c('体制チェック：名前だけ同じ人も「紐付いていない」に数える', /紐付いていない人 4人（名前だけ同じ 2人・アカウントなし 2人）/.test(t), t.slice(0, 600));
  await ev(`document.querySelector('#setBody [data-st="link"]').click()`); await wt(300);
  const m = await ev(`document.querySelector('.modal').innerText`);
  c('連携：3つに分けて数える', /紐付いている人 1人/.test(m) && /名前だけ同じ（まだ紐付いていない）2人/.test(m) && /アカウントがない人 2人/.test(m), m.slice(0, 400));
  c('名前だけ同じ人の一覧（二子・三子）に最初からチェック', (await ev(`document.querySelectorAll('.stNmC:checked').length`)) === 2 && /見本 二子/.test(m) && /見本 三子/.test(m));
  c('同じ名前のアカウントが2つある人（六子）は、まとめての対象にしない', !/GR0006[\s\S]*アカウント：/.test(await ev(`document.getElementById('stNm').innerText`)));
  await page.screenshot({ path: __dirname + '/../out/ckln192_link.png' });
  await ev(`(function(){ var x=[].filter.call(document.querySelectorAll('.stNmC'), function(i){ return /三子/.test(i.parentNode.innerText); })[0]; x.click(); })()`);
  c('チェックを外すとボタンの人数が変わる', /チェックした 1人を紐付ける/.test(await ev(`document.getElementById('stNmGo').textContent`)));
  await ev(`window.confirm = function(){ return true; }; document.getElementById('stNmGo').click()`); await wt(900);
  const u2 = await st(ev, 'users/u2'), u3 = await st(ev, 'users/u3');
  c('チェックした人だけ、名簿の番号と紐付ける（ckNo・ckSetBy・ckSetAt）', u2.ckNo === 'GR0002' && !!u2.ckSetBy && !!u2.ckSetAt && !u3.ckNo, JSON.stringify([u2, u3]));
  const t2 = await ev(`document.getElementById('setBody').innerText`);
  c('紐付けた後は数が減る', /紐付いていない人 3人（名前だけ同じ 1人・アカウントなし 2人）/.test(t2), t2.slice(0, 600));
  c('画面のエラーなし', !errs.length, errs.join('\n'));
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + e.message); process.exit(1); });

// 受付 v196：稼働で、ほかの日も見られる（‹ › ・日付）。イベントが無い日は「来ていない人」を出さない。架空データ・Firebase はスタブ
const path = require('path');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const pad = (n) => (n < 10 ? '0' : '') + n;
const d0 = new Date(), TODAY = d0.getFullYear() + '-' + pad(d0.getMonth() + 1) + '-' + pad(d0.getDate()), D8 = TODAY.replace(/-/g, '');
const st = (ev, p) => ev(`JSON.parse(JSON.stringify(window.__FBDATA[${JSON.stringify(p)}] || null))`);
const data = () => ({
  'checkinUnions/GRANT': { name: 'GRANT', unionAdmins: ['ua1'], admins: ['rc1'], leaders: ['ld1'], trainers: [], noPrefix: 'GR', area: '福岡', issuer: 'GRANT', kadouNotify: { ld1: ['見本 森'] } },
  'users/ua1': { name: '見本 管理', union: 'GRANT', status: 'active', unionSelectedV2: true },
  'users/rc1': { name: '見本 受付', union: 'GRANT', status: 'active', unionSelectedV2: true },
  'users/ld1': { name: '見本 長', union: 'GRANT', status: 'active', unionSelectedV2: true },
  'checkinMembers/GR0001': { no: 'GR0001', name: '見本 一', union: 'GRANT', group: '見本 上田' },
  'checkinMembers/GR0002': { no: 'GR0002', name: '見本 二', union: 'GRANT', group: '見本 上田', trainee: true },
  'checkinMembers/GR0003': { no: 'GR0003', name: '見本 三', union: 'GRANT', group: '見本 上田' },
  'checkinMembers/GR0004': { no: 'GR0004', name: '見本 四', union: 'GRANT', group: '見本 上田', active: false },
  'checkinMembers/GR0005': { no: 'GR0005', name: '見本 五', union: 'GRANT', group: '見本 森' },
  'checkinMembers/GR0006': { no: 'GR0006', name: '見本 六', union: 'GRANT', group: '見本 森' },
  'checkinEvents/e1': { name: 'ハウディ', date: TODAY, month: TODAY.slice(0, 7), unions: ['GRANT'], hostUnion: 'GRANT', recClosed: false },
  'checkinEvents/e1/attendance/GR0001': { no: 'GR0001', name: '見本 一', union: 'GRANT', atMs: new Date(TODAY + 'T18:05:00').getTime() },
  'checkinEvents/e1/attendance/GR0002': { no: 'GR0002', name: '見本 二', union: 'GRANT' },
  'checkinEvents/e1/attendance/GR0005': { no: 'GR0005', name: '見本 五', union: 'GRANT', status: 'pending' },
});
(async () => {
  const b = await P.browser();
  const { page, ev, wt, errs, ctx } = await P.open(b, { uid: 'ld1', data: data(), hash: '#kadou=GRANT_' + D8, vw: 390, vh: 844, wait: 2500 });
  const txt = () => ev(`document.getElementById('kadouBox').innerText`);
  let v = await txt();
  c('今日（イベントあり）：‹ 日付 › が出る・今日の印・表が出る（今まで通り）', /今日/.test(v) && !!(await ev(`document.querySelector('#kadouBox .kd-nav [data-kd="-1"]') && document.querySelector('#kadouBox .kd-nav [data-kd="1"]')`)) && (await ev(`document.querySelectorAll('#kadouBox .kd-t').length`)) >= 1, v);
  c('今日の時は「今日」のボタンは出さない', !(await ev(`document.querySelector('#kadouBox [data-kd="0"]')`)));
  await ctx.close();
  // テスト用の Firebase の代わりは where を見ないので、イベントが無い日は「イベントを入れないデータ」で試す
  const noEv = data(); Object.keys(noEv).forEach((k) => { if (/^checkinEvents\//.test(k)) delete noEv[k]; });
  const o2 = await P.open(b, { uid: 'ld1', data: noEv, hash: '#kadou=GRANT_' + D8, vw: 390, vh: 844, wait: 2500 });
  const ev2 = o2.ev, wt2 = o2.wt, txt2 = () => ev2(`document.getElementById('kadouBox').innerText`);
  v = await txt2();
  c('イベントが無い日：「来ていない人」の表を出さない・案内を出す', (await ev2(`document.querySelectorAll('#kadouBox .kd-t').length`)) === 0 && !/来ていない人の|見本 三/.test(v) && /この日のイベントはありません。来た人・来ていない人は、イベントがある日だけ出します/.test(v), v);
  c('イベントが無い日は系列のボタンも出さない', (await ev2(`document.querySelectorAll('#kadouBox [data-kv]').length`)) === 0);
  await o2.page.screenshot({ path: OUT + '/ckkd196_noev.png' });
  await ev2(`document.querySelector('#kadouBox [data-kd="-1"]').click()`); await wt2(1200);
  v = await txt2();
  const y = new Date(Date.now() - 86400000), Y = pad(y.getMonth() + 1) + '/' + pad(y.getDate());
  c('‹ で前の日：その日の日付になる・「今日」のボタンが出る', v.indexOf(Y) >= 0 && !!(await ev2(`document.querySelector('#kadouBox [data-kd="0"]')`)), v.slice(0, 120));
  await ev2(`document.querySelector('#kadouBox [data-kd="0"]').click()`); await wt2(1200);
  c('「今日」のボタンで今日に戻る', /今日/.test(await txt2()) && !(await ev2(`document.querySelector('#kadouBox [data-kd="0"]')`)));
  await ev2(`(function(){ var i=document.getElementById('kdDay'); i.value='2026-01-05'; i.dispatchEvent(new Event('change')); })()`); await wt2(1200);
  v = await txt2();
  c('日付を選ぶと、その日になる（01/05）', /01\/05（月）/.test(v), v.slice(0, 80));
  await ev2(`document.querySelector('#kadouBox [data-kd="1"]').click()`); await wt2(1200);
  c('› で次の日（01/06）', /01\/06（火）/.test(await txt2()));
  c('エラーなし', errs.length === 0 && o2.errs.length === 0, errs.concat(o2.errs).join(' | '));
  await o2.ctx.close(); await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + e.message); process.exit(1); });

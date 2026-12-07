// 受付 v191：稼働のお知らせ（設定の画面・今日の稼働・通知から開く #kadou・受付終了の順番待ち）。架空データ・Firebase はスタブ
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
const openSet = async (ev, wt) => {
  await ev(`(function(){ var x=document.getElementById('gxHintOk'); if(x) x.click(); })()`);
  await ev(`document.querySelector('nav button[data-pane="pSet"]').click()`); await wt(400);
  await ev(`(function(){ var s=document.getElementById('setUnionSel'); s.value='GRANT'; s.dispatchEvent(new Event('change')); })()`); await wt(1300);
};
(async () => {
  const b = await P.browser();
  // ① ユニオン管理者：送り先と系列を決める
  {
    const { page, ev, wt, errs, ctx } = await P.open(b, { uid: 'ua1', data: data(), vw: 390, vh: 844, wait: 2000, evalHook: true });
    await openSet(ev, wt);
    c('設定のメニューに「📊 稼働のお知らせ」（1人に送る設定）', /稼働のお知らせ[\s\S]*1人に送る設定/.test(await ev(`document.getElementById('setBody').innerText`)));
    await ev(`document.querySelector('#setBody [data-st="kadou"]').click()`); await wt(300);
    const t = await ev(`document.getElementById('kdList').innerText`);
    c('送り先の候補はユニオン管理者・リーダー・受付管理者', /見本 管理/.test(t) && /見本 長/.test(t) && /見本 受付/.test(t), t);
    c('今の設定（見本 長 → 見本 森）が入っている', await ev(`document.querySelector('[data-kon="ld1"]').checked && document.querySelector('[data-kg="ld1"][data-g="見本 森"]').classList.contains('on')`));
    // 見本 管理 にも送る（見本 上田）
    await ev(`(function(){ var x=document.querySelector('[data-kon="ua1"]'); x.checked=true; x.dispatchEvent(new Event('change')); })()`);
    await ev(`document.getElementById('kdSave').click()`); await wt(300);
    c('系列を選ばずに保存しようとすると止める', !!(await ev(`document.getElementById('kdSave')`)));
    await ev(`document.querySelector('[data-kg="ua1"][data-g="見本 上田"]').click()`);
    await page.screenshot({ path: OUT + '/ckkadou191_set.png' });
    await ev(`document.getElementById('kdSave').click()`); await wt(800);
    const u = await st(ev, 'checkinUnions/GRANT');
    c('保存：kadouNotify＝{ 見本 長: 見本 森, 見本 管理: 見本 上田 }', Object.keys(u.kadouNotify).length === 2 && JSON.stringify(u.kadouNotify.ld1) === '["見本 森"]' && JSON.stringify(u.kadouNotify.ua1) === '["見本 上田"]', JSON.stringify(u.kadouNotify));
    // 今日の稼働を見る
    await ev(`document.querySelector('#setBody [data-st="kadou"]').click()`); await wt(300);
    await ev(`document.getElementById('kdView').click()`); await wt(1200);
    const v = await ev(`document.getElementById('kdBox').innerText`);
    const rows = JSON.parse(await ev(`JSON.stringify([].map.call(document.querySelectorAll('#kdBox .kd-t tbody tr'), function(r){ return [].map.call(r.cells, function(c){ return c.innerText.trim(); }).join('|'); }))`));
    c('今日の稼働：見本 上田系列 2/3人（無効は数えない・研修生も数える）', /見本 上田系列\s*2\s*\/\s*3人/.test(v), v);
    c('v194 表：来ていない人が上・来た人に受付の時刻・研修生の印', JSON.stringify(rows) === JSON.stringify(['GR0003|見本 三|—|来ていない', 'GR0001|見本 一|18:05|✓ 来た', 'GR0002|見本 二研修生|✓|✓ 来た']), JSON.stringify(rows));
    c('今日の稼働：受付中のイベントを出す', /ハウディ・受付中/.test(v));
    await page.screenshot({ path: OUT + '/ckkadou191_view.png', fullPage: true });
    // 受付終了の順番待ち（今日のイベントだけ）
    await ev(`window.__ckEval("ckKadouQueue({ date: todayStr(), unions: ['GRANT', 'U2'] }); ckKadouQueue({ date: '2000-01-01', unions: ['GRANT'] })")`); await wt(300);
    const q1 = await st(ev, 'kadouQueue/GRANT_' + D8), q2 = await st(ev, 'kadouQueue/U2_' + D8), q3 = await st(ev, 'kadouQueue/GRANT_20000101');
    c('受付終了：参加ユニオンごとに順番待ちを置く（今日のイベントだけ）', q1 && q1.un === 'GRANT' && q1.date === TODAY && typeof q1.at === 'number' && q2 && !q3, JSON.stringify([q1, q2, q3]));
    c('ユニオン管理者：エラーなし', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  // ② 受付管理者：見るだけ
  {
    const { ev, wt, ctx } = await P.open(b, { uid: 'rc1', data: data(), vw: 390, vh: 844, wait: 2000 });
    await openSet(ev, wt);
    await ev(`document.querySelector('#setBody [data-st="kadou"]').click()`); await wt(300);
    c('受付管理者：スイッチは押せない・保存ボタンが無い', await ev(`!document.getElementById('kdSave') && [].every.call(document.querySelectorAll('#kdList [data-kon]'), function(x){ return x.disabled; })`));
    await ctx.close();
  }
  // ③ 通知から開く（#kadou）：その人の系列だけ
  {
    const { page, ev, wt, errs, ctx } = await P.open(b, { uid: 'ld1', data: data(), hash: '#kadou=GRANT_' + D8, vw: 390, vh: 844, wait: 2500 });
    const v = await ev(`document.getElementById('kadouBox').innerText`);
    c('#kadou：稼働の画面が出る・その人の系列（見本 森）だけ', await ev(`!document.getElementById('vKadou').classList.contains('hide')`) && /見本 森系列\s*0\s*\/\s*2人/.test(v) && !/見本 上田系列/.test(v), v);
    const rows2 = JSON.parse(await ev(`JSON.stringify([].map.call(document.querySelectorAll('#kadouBox .kd-t tbody tr.no'), function(r){ return r.cells[1].innerText.trim(); }))`));
    c('#kadou：申請中の人は来ていない（表の上に2人）', JSON.stringify(rows2) === JSON.stringify(['見本 五', '見本 六']), JSON.stringify(rows2));
    c('#kadou：390px で横にはみ出さない', await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    await page.screenshot({ path: OUT + '/ckkadou191_push.png', fullPage: true });
    await ev(`document.querySelector('#kadouBox [data-kv="見本 上田"]').click()`); await wt(800);
    c('#kadou：系列を足して見られる', /見本 上田系列/.test(await ev(`document.getElementById('kadouBox').innerText`)));
    c('#kadou：エラーなし', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

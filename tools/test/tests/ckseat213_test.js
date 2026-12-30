// 受付 v213：DLR のリザーブ席（イベントで「リザーブ席を受け付ける」にした DLR だけ、予約の時に 2席／3席を取れる）。
//   架空データ・Firebase はスタブ
const path = require('path');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const pad = (n) => (n < 10 ? '0' : '') + n;
const d0 = new Date(), dd = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 3);
const DAY = dd.getFullYear() + '-' + pad(dd.getMonth() + 1) + '-' + pad(dd.getDate());
const st = (ev, p) => ev(`JSON.parse(JSON.stringify(window.__FBDATA[${JSON.stringify(p)}] || null))`);
const data = (x) => Object.assign({
  'users/tr1': { name: '見本 担当', union: 'GRANT', area: '福岡', status: 'active', unionSelectedV2: true },
  'checkinUnions/GRANT': { trainers: ['tr1'], noPrefix: 'GR', area: '福岡' },
  'checkinUnions/ANTARES': { area: '福岡' },
  'trainerNda/tr1__2026-10-19': { uid: 'tr1' },
  'checkinEvents/eA': { name: 'DLR', date: DAY, month: DAY.slice(0, 7), hostUnion: 'ANTARES', unions: ['ANTARES'], seatOn: true },
  'checkinEvents/eG': { name: 'DLR', date: DAY, month: DAY.slice(0, 7), hostUnion: 'GRANT', unions: ['GRANT'] },
  'checkinEvents/eA/seats/AN0001': { no: 'AN0001', name: '見本 先客', union: 'ANTARES', n: 3, ref: '見本 紹介A', b: '見本 B', by: 'x', byName: '見本 他', atMs: 1 },
  'checkinMembers/GR0009': { no: 'GR0009', name: '見本 研修', union: 'GRANT', trainee: true, regBy: 'tr1', referrer: '見本 紹介', cardToken: 'tk9', trainings: {} },
  'cards/tk9': { no: 'GR0009', name: '見本 研修', union: 'GRANT', trainee: true },
  'cardClaims/GR0009': { t: 'tk9' },
}, x || {});
const pick = async (ev, wt, evId) => {
  await ev(`(function(){ var a=document.getElementById('dlrAreaSel'); a.value='__all'; a.dispatchEvent(new Event('change')); })()`); await wt(100);
  await ev(`(function(){ var s=document.getElementById('dlrEv'); for(var i=0;i<s.options.length;i++){ if(/${evId === 'eA' ? 'ANTARES' : 'GRANT'}/.test(s.options[i].text)){ s.value=s.options[i].value; } } s.dispatchEvent(new Event('change')); })()`); await wt(400);
};
const openRsv = (ev) => ev(`window.__ckEval("dlrRsvModal(Object.assign({}, window.__FBDATA['checkinMembers/GR0009']), null)")`);
(async () => {
  const b = await P.browser();
  {
    const { page, ev, wt, errs, ctx } = await P.open(b, { uid: 'tr1', hash: '#trainer', data: data(), vw: 390, vh: 844, wait: 2200, evalHook: true });
    await ev(`(function(){ var x=document.getElementById('gxHintOk'); if(x) x.click(); })()`);
    await openRsv(ev); await wt(800);
    await pick(ev, wt, 'eG');
    c('リザーブ席の無い DLR では欄が出ない', await ev(`document.getElementById('dlrSeatBox').innerHTML === ''`));
    await pick(ev, wt, 'eA');
    c('リザーブ席を受け付ける DLR では欄が出る（なし／2席／3席）', await ev(`document.querySelectorAll('#dlrSeatBox [data-sn]').length === 3`));
    c('紹介者は名簿から入っている', (await ev(`document.getElementById('dlrSeatRef').value`)) === '見本 紹介');
    c('この回のいまの席数が出る（3席・1件）', /いま 3席（1件）/.test(await ev(`document.getElementById('dlrSeatCnt').textContent`)), await ev(`document.getElementById('dlrSeatCnt').textContent`));
    await ev(`document.querySelector('#dlrSeatBox [data-sn="3"]').click()`);
    await page.screenshot({ path: OUT + '/ckseat213_rsv.png' });
    await ev(`document.getElementById('dlrGo').click()`); await wt(400);
    c('3席で B さんが空だと止める', !(await st(ev, 'checkinEvents/eA/seats/GR0009')) && !!(await ev(`document.getElementById('dlrGo')`)));
    await ev(`(function(){ document.getElementById('dlrSeatB').value='見本 びー'; document.getElementById('dlrGo').click(); })()`); await wt(1200);
    const m = await st(ev, 'checkinMembers/GR0009'), cd = await st(ev, 'cards/tk9'), s = await st(ev, 'checkinEvents/eA/seats/GR0009');
    c('保存：名簿の予約に席（3席・紹介者・B）', m.dlrRsv && m.dlrRsv.evId === 'eA' && JSON.stringify(m.dlrRsv.seat) === JSON.stringify({ n: 3, ref: '見本 紹介', b: '見本 びー' }), JSON.stringify(m.dlrRsv));
    c('保存：会員証のチケットにも席', cd.dlrRsv && cd.dlrRsv.seat && cd.dlrRsv.seat.n === 3);
    c('保存：主催の一覧用にイベントの下へ1件', s && s.n === 3 && s.name === '見本 研修' && s.union === 'GRANT' && s.by === 'tr1' && s.ref === '見本 紹介' && s.b === '見本 びー', JSON.stringify(s));
    // 主催の一覧
    await ev(`window.__ckEval("ckEvSeatsModal({ id: 'eA', name: 'DLR', date: '${DAY}' })")`); await wt(600);
    const t = await ev(`document.getElementById('seBox').innerText`);
    c('主催の一覧：合計 6席（2件）・研修生と紹介者・B', /合計\s*6席（2件・3席 2件／2席 0件）/.test(t) && /見本 研修/.test(t) && /見本 びー/.test(t), t);
    await page.screenshot({ path: OUT + '/ckseat213_list.png' });
    c('390px で横にはみ出さない', await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    await ev(`document.getElementById('modalHost').innerHTML=''`);
    // 日程を変える → 前の席を空ける
    await ev(`window.__ckEval("dlrRsvModal(Object.assign({}, window.__FBDATA['checkinMembers/GR0009']), null)")`); await wt(800);
    c('開き直すと 3席が選ばれている', await ev(`!!document.querySelector('#dlrSeatBox [data-sn="3"].on')`));
    await pick(ev, wt, 'eG');
    await ev(`document.getElementById('dlrGo').click()`); await wt(1000);
    const m2 = await st(ev, 'checkinMembers/GR0009');
    c('リザーブ席の無い日程に変える → 前の席を空け、予約から席を外す', !(await st(ev, 'checkinEvents/eA/seats/GR0009')) && m2.dlrRsv.evId === 'eG' && !m2.dlrRsv.seat, JSON.stringify(m2.dlrRsv));
    // 2席で取り直して、予約を取り消す → 席も空く
    await openRsv(ev); await wt(800); await pick(ev, wt, 'eA');
    await ev(`document.querySelector('#dlrSeatBox [data-sn="2"]').click()`); await ev(`document.getElementById('dlrGo').click()`); await wt(1000);
    c('2席で取る（B は入らない）', JSON.stringify((await st(ev, 'checkinEvents/eA/seats/GR0009')) || {}).indexOf('"n":2') >= 0 && (await st(ev, 'checkinEvents/eA/seats/GR0009')).b === '');
    await openRsv(ev); await wt(800);
    await ev(`document.getElementById('dlrDel').click()`); await wt(1000);
    c('予約を取り消すと、席も空く', !(await st(ev, 'checkinEvents/eA/seats/GR0009')) && !(await st(ev, 'checkinMembers/GR0009')).dlrRsv);
    // ほかのユニオンの受付（会員証から照会）にも予約・席が届く
    const v = await ev(`window.__ckEval("ckVisitorLookup('GR0009', null).then(function(v){ window.__v = v; })").then(function(){ return new Promise(function(r){ setTimeout(function(){ r(JSON.stringify(window.__v && window.__v.dlrRsv !== undefined)); }, 300); }); })`);
    c('ほかのユニオンの受付の照会にも、DLR 予約（席）を持ってくる', v === 'true', v);
    c('エラーなし', errs.length === 0, errs.join(' | '));
    await ctx.close();
  }
  // 本人の招待チケット
  {
    const d = data({ 'cards/tk9': { no: 'GR0009', name: '見本 研修', union: 'GRANT', trainee: true, dlrRsv: { date: DAY, timeFrom: '20:00', timeTo: '22:00', evName: 'DLR', evUnion: 'ANTARES', byName: '見本 担当', msg: '', seat: { n: 3, ref: '見本 紹介', b: '見本 びー' } } } });
    const { page, ev, ctx } = await P.open(b, { uid: null, hash: '#c=tk9', data: d, vw: 390, vh: 844, wait: 2500 });
    const t = await ev(`(document.getElementById('dlrArea')||{}).innerText||''`);
    c('招待チケットに「🪑 リザーブ席 3席（ご本人・紹介者さん・Bさん）」', /リザーブ席 3席（ご本人・見本 紹介さん・見本 びーさん）/.test(t), t);
    const tk = await page.$('#dlrArea .dlrticket');
    if (tk) await tk.screenshot({ path: OUT + '/ckseat213_ticket.png' });
    await ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

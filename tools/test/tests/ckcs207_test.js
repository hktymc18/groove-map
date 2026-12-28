// 受付 v207：お客さんのアプリの「相談」が出たり消えたりする件（Slack T-008）（架空データ）
//   ① 設定の読み込みが失敗しても、前に読んだ設定で「相談」を出す
//   ② 前の設定がなくて失敗した時は、4秒あけて読み直して出す
//   ③ 「INVITATION を試すメンバー」（un.{ユニオン}.nos）が招待したお客さんにも出す（番号を1人ずつ入れなくてよい）
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const TA = '0123456789abcdef0123456789abcdef', UA = 'u17620000000001';
const data = (un, card) => ({ ['cards/' + TA]: Object.assign({ kind: 'user', no: UA, name: '見本 はなこ', union: 'MIHON', active: true, visits: 1 }, card || {}), ['cardClaims/' + UA]: { t: TA },
  ['ckBind/' + TA]: { uids: ['dev-1'], by: 'self', at: 1 }, 'checkinConfig/beauty': { un: { MIHON: un } } });
const cacheOld = (g) => `try{ localStorage.setItem('bci_cs_cfg', JSON.stringify({ at: Date.now() - 120 * 60000, g: ${JSON.stringify(g)} })); }catch(e){}`;
const fail = (n) => `window.__FBGETFAIL = { re: /checkinConfig\\/beauty/, n: ${n} };`;
(async () => {
  const b = await P.browser();
  const shown = (o) => o.ev(`!document.getElementById('uaSegCs').hidden`);
  // ①
  let o = await P.open(b, { hash: '#c=' + TA, data: data({ cs: 'all' }), init: cacheOld({ open: false, nos: [], un: { MIHON: { cs: 'all' } } }) + fail(5) + 'window.__FBANON = "dev-1";', wait: 2800 });
  c('① 読み込みが失敗しても、前に読んだ設定で「相談」が出る', await shown(o));
  c('エラーなし', !o.errs.length, o.errs.join(' / '));
  await o.ctx.close();
  // ②
  o = await P.open(b, { hash: '#c=' + TA, data: data({ cs: 'all' }), init: fail(1) + 'window.__FBANON = "dev-1";', wait: 1500 });
  c('② 前の設定がなく、はじめの読み込みが失敗：まだ出ない', !(await shown(o)));
  await o.wt(5000);
  c('② 4秒あけて読み直して「相談」が出る', await shown(o));
  await o.ctx.close();
  // ③
  o = await P.open(b, { hash: '#c=' + TA, data: data({ cs: 'test', nos: ['MIHON002'], csNos: [] }, { referrerNo: 'MIHON002' }), init: 'window.__FBANON = "dev-1";', wait: 2800 });
  c('③ 試すメンバーが招待したお客さんには「相談」が出る', await shown(o));
  await o.ctx.close();
  o = await P.open(b, { hash: '#c=' + TA, data: data({ cs: 'test', nos: ['MIHON002'], csNos: [] }, { referrerNo: 'MIHON009' }), init: 'window.__FBANON = "dev-1";', wait: 2800 });
  c('③ 試すメンバー以外が招待したお客さんには出ない', !(await shown(o)));
  await o.ctx.close();
  // ④ 💜 v210: 端末の確認（匿名ログイン）が終わらなくても、タブは先に出る。8秒で止めてやり直し、使えるようになる
  o = await P.open(b, { hash: '#c=' + TA, data: Object.assign(data({ cs: 'all' }), { ['ckBind/' + TA]: { uids: [], by: 'self', at: 1 } }), init: 'window.__FBANON = "dev-1"; window.__FBANONHOLD = 1;', wait: 2500 });
  c('④ 端末の確認が終わらなくても「相談」のタブは出る', await shown(o));
  await o.page.click('#uaTabs [data-tab="friends"]').catch(() => {}); await o.page.click('#uaSegCs').catch(() => {}); await o.wt(300);
  c('④ その間は「相談の準備をしています」', /相談の準備をしています/.test(await o.ev(`(document.getElementById('csArea') || {}).innerText || ''`)));
  await o.wt(13000);
  c('④ 8秒で止めてやり直すと、相談が使える（「電波の良い所で」にならない）', !/電波の良い所で|準備をしています/.test(await o.ev(`(document.getElementById('csArea') || {}).innerText || ''`)) && !!(await o.ev(`!!document.getElementById('csNew') || /相談する/.test(document.getElementById('csArea').innerText)`)));
  c('エラーなし（④）', !o.errs.length, o.errs.join(' / '));
  await o.ctx.close();
  // ⑤ 💜 v210: ホーム画面から開いた時は「今日」に、アイコンの数字の意味を出す（Slack T-015）
  const T = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const pl = { ['cards/' + TA + '/plan/me']: { course: 'diet', qs: ['water', 'walk'], start: T, days: {}, atMs: 1, ob: 1 } };
  const SA = `Object.defineProperty(window.navigator, 'standalone', { get: function(){ return true; } });`;
  o = await P.open(b, { hash: '#c=' + TA, data: Object.assign(data({ cs: 'test' }), pl), init: SA + 'window.__FBANON = "dev-1";', wait: 2600 });
  await o.page.click('#uaTabs [data-tab="today"]').catch(() => {}); await o.wt(300);
  c('⑤ ホーム画面から開くと「アイコンの数字「2」は、今日のこりのクエストの数」', /アイコンの数字「2」は、今日のこりのクエストの数/.test(await o.ev(`(document.getElementById('tdBadge') || {}).innerText || ''`)));
  await o.ctx.close();
  o = await P.open(b, { hash: '#c=' + TA, data: Object.assign(data({ cs: 'test' }), pl), init: 'window.__FBANON = "dev-1";', wait: 2600 });
  await o.page.click('#uaTabs [data-tab="today"]').catch(() => {}); await o.wt(300);
  c('⑤ ブラウザで開いた時は出さない', !(await o.ev(`!!document.getElementById('tdBadge')`)));
  await o.ctx.close();
  // ⑥ 💜 v211: Beauty（お客さんのカード）は、絵文字を紫の線のアイコンにする。受付の画面はそのまま
  o = await P.open(b, { hash: '#c=' + TA, data: Object.assign(data({ cs: 'all' }), pl), init: 'window.__FBANON = "dev-1";', wait: 2600 });
  await o.page.click('#uaTabs [data-tab="today"]').catch(() => {}); await o.wt(300);
  const ei = await o.ev(`(function(){
    var raw = 0, w = document.createTreeWalker(document.getElementById('uaApp') || document.body, 4, null, false), n;
    while((n = w.nextNode())){ var p = n.parentNode; if(p.closest && p.closest('.emo-t, textarea, script, style')) continue; if(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(n.nodeValue.replace(/[✓✕★☆✦✔♂♀]/g, ''))) raw++; }
    var s = document.querySelector('svg.ei');
    return { on: document.documentElement.classList.contains('ei-on'), n: document.querySelectorAll('svg.ei').length, raw: raw, c: s ? getComputedStyle(s).color : '' };
  })()`);
  c('⑥ お客さんのカードは線のアイコン（紫）・置きかえていない絵文字なし', ei.on && ei.n > 0 && ei.raw === 0 && ei.c === 'rgb(106, 63, 209)', JSON.stringify(ei));
  await o.ctx.close();
  o = await P.open(b, { hash: '', data: {}, wait: 1500 });
  c('⑥ 受付の画面は今のまま（線のアイコンに切りかえない）', !(await o.ev(`document.documentElement.classList.contains('ei-on')`)));
  await o.ctx.close();
  // ⑦ 💜 v212（T-017）：端末が覚えたカード（紹介者の番号なし）で先に開いても、本物のカードが届いたら「相談」が出る。覚える形にも紹介者の番号を入れる
  const cached = JSON.stringify({ kind: 'user', no: UA, name: '見本 はなこ', union: 'MIHON', referrer: '', tm: false, visits: 1 });
  o = await P.open(b, { hash: '#c=' + TA, data: data({ cs: 'test', nos: ['MIHON002'], csNos: [] }, { referrerNo: 'MIHON002' }),
    init: `try{ localStorage.setItem('bci_card_${TA}', ${JSON.stringify(cached)}); }catch(e){} window.__FBANON = "dev-1"; window.__FBGETDELAY = { re: /^cards\\//, ms: 1500 };`, wait: 3800, evalHook: true });
  c('⑦ 覚えたカード（紹介者の番号なし）で開いても「相談」が出る', await shown(o));
  c('⑦ 覚える形に紹介者の番号が入る', (await o.ev(`JSON.parse(localStorage.getItem('bci_card_${TA}') || '{}').referrerNo`)) === 'MIHON002');
  // ⑧ 💜 v212（T-018）：ラウンジの投稿欄が、みんなの投稿より上
  c('⑧ ラウンジの投稿欄がいちばん上', await o.ev(`(function(){ var w = document.querySelector('.lgwrap'), t = document.getElementById('lgText'), l = w && (w.querySelector('.lg-list') || w.querySelector('.pz-note')); return !!(t && l && (t.compareDocumentPosition(l) & 4)); })()`));
  // ⑨ 💜 v212（T-016）：1日の区切りは夜2時。来場の日付（todayStr）は0時のまま
  const day = await o.ev(`(function(){ var N = Date.now, f = function(h, m){ var d = new Date(2026, 11, 28, h, m); Date.now = function(){ return d.getTime(); }; var r = window.__ckEval('ckCareDay()'); Date.now = N; return r; }; return [f(1, 30), f(2, 0), f(23, 59)]; })()`);
  c('⑨ 1:30 は前の日・2:00 からその日・23:59 はその日', JSON.stringify(day) === JSON.stringify(['2026-12-27', '2026-12-28', '2026-12-28']), JSON.stringify(day));
  await o.ctx.close();
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

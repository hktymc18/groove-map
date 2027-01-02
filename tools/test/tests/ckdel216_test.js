// 受付 v216：お客さんが相談を消す・オーナーが消す・オーナーは記録を残せない時は読まない・名簿の取り込みの範囲（架空データ）
const path = require('path'), P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out'), TA = '0123456789abcdef0123456789abcdef', UA = 'u1785000000001', OWN = 'j2DPDAccCygHmR9i5K3bTvHnH0V2', now = Date.now();
const TH = (x) => Object.assign({ tk: TA, un: 'REVE', cno: UA, cname: '見本 はなこ', sUid: 'st1', sName: '見本 りな', topic: 'skin', st: 'open', last: { by: 'u', t: 'x', at: now }, uRead: now, sRead: 0, byStaff: false, at: now - 1000, upAt: now }, x || {});
const base = (x) => Object.assign({ ['cards/' + TA]: { kind: 'user', no: UA, name: '見本 はなこ', union: 'REVE', active: true, visits: 1 }, ['cardClaims/' + UA]: { t: TA },
  ['cards/' + TA + '/plan/me']: { course: 'yuragi', goal: 'x', qs: ['a'], start: '2026-12-01', days: {}, ob: 1, atMs: 1 }, ['ckBind/' + TA]: { uids: ['dev-1'], by: 'self', at: now - 86400000 },
  'checkinConfig/beauty': { csNos: [UA], testers: [OWN] }, 'checkinUnions/REVE': { name: 'REVE' }, 'ckCs/REVE/s/st1': { name: '見本 りな', tags: ['skin'], off: false, ord: 1 },
  ['users/' + OWN]: { name: '見本 おーなー', union: 'REVE', unionSelectedV2: true, status: 'active', email: 'a@example.com', privacy: { ver: '2026-10', at: '2026-10-01T00:00:00Z' } },
  'ckDm/a': TH(), 'ckDm/a/m/1': { by: 'u', uid: 'dev-1', t: '消す相談', at: now - 900 }, 'ckDm/a/m/2': { by: 's', uid: 'st1', t: '返事', at: now - 800 },
  'ckDm/b': TH({ sName: '見本 まい', rep: { at: now }, upAt: now - 5 }), 'ckDm/b/m/1': { by: 'u', uid: 'dev-1', t: '報告した相談', at: now - 900 } }, x || {});
(async () => {
  const b = await P.browser();
  {
    const o = await P.open(b, { hash: '#c=' + TA, data: base(), wait: 2800, evalHook: true, init: 'window.__FBANON = "dev-1"; window.confirm = function(t){ window.__cf = t; return true; };' });
    const keys = () => o.ev(`Object.keys(window.__FBDATA).filter(function(k){ return k.indexOf('ckDm/') === 0; }).sort().join()`);
    await o.page.click('#uaTabs [data-tab="friends"]'); await o.wt(200); await o.page.click('#uaSegCs'); await o.wt(400);
    await o.page.evaluate((x) => { window.__ckEval(x); }, `ckCsOpen(gCs.threads.filter(function(t){ return t.id === 'b'; })[0])`); await o.wt(500);
    await o.ev(`document.getElementById('csDel').click()`); await o.wt(400);
    c('報告して対応待ちの相談は、消せない', /ckDm\/b,ckDm\/b\/m\/1/.test(await keys()));
    await o.ev(`document.getElementById('csCl').click()`); await o.wt(200);
    await o.page.evaluate((x) => { window.__ckEval(x); }, `ckCsOpen(gCs.threads.filter(function(t){ return t.id === 'a'; })[0])`); await o.wt(500);
    await o.page.screenshot({ path: OUT + '/ckdel216_user.png' });
    c('「この相談を消す」が、下のボタンの帯に隠れない', await o.ev(`document.getElementById('csDel').getBoundingClientRect().bottom <= document.querySelector('.modal .btns').getBoundingClientRect().top + 1`));
    await o.ev(`document.getElementById('csDel').click()`); await o.wt(600);
    c('消すと、相談とメッセージが全部消える（ほかの相談は残る）', (await keys()) === 'ckDm/b,ckDm/b/m/1', await keys());
    c('消す前に、元に戻せないことを聞く', /元に戻せません/.test(await o.ev('window.__cf')));
    c('一覧からも消える', (await o.ev(`window.__ckEval('gCs.threads.length')`)) === 1);
    c('エラーなし（お客さん）', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  {
    const o = await P.open(b, { uid: '', data: base(), wait: 2600, evalHook: true, init: 'window.confirm = function(t){ window.__cf = t; return true; };' });
    await o.page.addStyleTag({ content: '#toast,#rnPopOv,#gxHint{display:none!important}' });
    await o.page.click('nav button[data-pane="pBeauty"]'); await o.wt(900);
    await o.page.evaluate((x) => { window.__ckEval(x); }, `btDrOpen(gBt.dr.filter(function(t){ return t.id === 'a'; })[0])`); await o.wt(500);
    await o.page.screenshot({ path: OUT + '/ckdel216_owner.png' });
    await o.ev(`document.getElementById('drDel').click()`); await o.wt(600);
    c('オーナーが相談を消せる・一覧からも消える', !(await o.ev(`!!window.__FBDATA['ckDm/a'] || !!window.__FBDATA['ckDm/a/m/1']`)) && (await o.ev(`window.__ckEval('gBt.dr.length')`)) === 1);
    // 記録を残せない時
    await o.page.evaluate((x) => { window.__ckEval(x); }, `(function(){ var col = db.collection.bind(db); db.collection = function(n){ var C = col(n); if(n !== 'ckDm') return C; var D = C.doc.bind(C); C.doc = function(id){ var r = D(id), rc = r.collection.bind(r); r.collection = function(s){ if(s !== 'olog') return rc(s); return { doc: function(){ return { get: function(){ return Promise.resolve({ exists: false }); }, set: function(){ return Promise.reject({ code: 'permission-denied' }); } }; } }; }; return r; }; return C; }; })()`);
    await o.page.evaluate((x) => { window.__ckEval(x); }, `btDrOpen(gBt.dr[0])`); await o.wt(500);
    c('読んだ記録を残せない時は、中身を出さない', !/報告した相談/.test(await o.ev(`document.body.innerText`)));
    c('エラーなし（オーナー）', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  await b.close();
  const T = require('../lib/head.js')(), w = T.w; T.login();
  const reads = []; let deny = true, code = 'permission-denied';
  const q = (cs) => ({ where: (f, op, v) => q(cs.concat([f + '=' + (v && v._ms != null ? 'ms' : v)])), get: () => { const k = cs.join('&'); reads.push(k); return deny && k.indexOf('referrerNo') < 0 ? Promise.reject({ code }) : Promise.resolve({ forEach() {}, k }); } });
  w.db.collection = () => q([]);
  w.firebase = w.firebase || {}; w.firebase.firestore = w.firebase.firestore || {}; w.firebase.firestore.Timestamp = { fromMillis: (m) => ({ _ms: m }) };
  w.currentUser.ckNo = 'N5';
  const r = await w._umCkGet('U', 5);
  c('NAVIGATOR：全員分を読めない人は、自分が紹介した人だけを読む', r.k === 'union=U&referrerNo=N5', reads.join(' | '));
  w.currentUser.ckNo = ''; let n = 0; (await w._umCkGet('U')).forEach(() => n++);
  c('受付の番号がない人は、だれも取り込まない', n === 0);
  code = 'unavailable'; c('電波などのエラーは、そのままエラーにする', await w._umCkGet('U').then(() => false, () => true));
  deny = false; c('管理者などは、今までどおり全員分', (await w._umCkGet('U')).k === 'union=U');
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

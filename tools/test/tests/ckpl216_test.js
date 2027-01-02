// 受付 v216（Slack T-021）：プランを変える で、同じクエストを2つ以上の時間に・量（1.5L）を選ぶ・自分のクエストを2こまで（架空データ）
const path = require('path'), fs = require('fs');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const pad = n => (n < 10 ? '0' : '') + n, ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const care = () => { const d = new Date(); if (d.getHours() < 2) d.setDate(d.getDate() - 1); return d; };
const day = n => { const d = care(); d.setDate(d.getDate() + n); return ymd(d); };
const TA = '0123456789abcdef0123456789abcdef', UA = 'u17620000000001', T = day(0);
(async () => {
  const H = fs.readFileSync(P.R + '/checkin/index.html', 'utf8');
  const b = await P.browser();
  const data = { ['cards/' + TA]: { kind: 'user', no: UA, name: '見本 はなこ', union: 'ANTARES', active: true, visits: 2 }, ['cardClaims/' + UA]: { t: TA },
    ['cards/' + TA + '/plan/me']: { course: 'inner', why: '夏まで', qs: ['supp', 'water3'], when: { supp: 'am', water3: 'pm' }, wk: 4, ob: 1, start: day(-3), days: {}, atMs: 1 } };
  const o = await P.open(b, { hash: '#c=' + TA, data, wait: 3000 });
  await o.page.addStyleTag({ content: '#toast{display:none!important}' });
  await o.ev(`document.querySelector('#uaTabs [data-tab="me"]').click()`); await o.wt(300);
  await o.ev(`document.getElementById('meEdit').click()`); await o.wt(400);
  // ① サプリを朝と寝る前の両方に
  await o.ev(`document.querySelector('#mypQs [data-q="supp"][data-s="bed"]').click()`); await o.wt(100);
  c('① 時間は2つ以上えらべる（朝・寝る前がオン）', (await o.ev(`[].filter.call(document.querySelectorAll('#mypQs [data-q="supp"].on'), function(){ return 1; }).length`)) === 2);
  await o.ev(`document.querySelector('#mypQs [data-q="supp"][data-s="am"]').click()`); await o.ev(`document.querySelector('#mypQs [data-q="supp"][data-s="bed"]').click()`); await o.wt(100);
  c('① 最後の1つは外せない（寝る前だけ残る）', (await o.ev(`[].map.call(document.querySelectorAll('#mypQs [data-q="supp"].on'), function(x){ return x.getAttribute('data-s'); }).join()`)) === 'bed');
  await o.ev(`document.querySelector('#mypQs [data-q="supp"][data-s="am"]').click()`); await o.wt(100);
  // ② 水の量を2Lに
  await o.ev(`document.querySelector('#mypQs [data-amt="water3"][data-v="2"]').click()`); await o.wt(300);
  c('② 量を選ぶと文が変わる（水を2L飲んだ）', /水を2L飲んだ/.test(await o.ev(`document.getElementById('mypQs').innerText`)));
  // ③ 自分のクエストを足す（2こまで）
  await o.ev(`document.getElementById('mypMy').value = '夜のサプリをとった'; document.getElementById('mypMyAdd').click()`); await o.wt(300);
  c('③ 自分のクエストが一覧に出て、選ばれている', await o.ev(`(function(){ var i = document.querySelector('#mypQs input[value="my1"]'); return !!i && i.checked && /夜のサプリをとった/.test(i.parentNode.textContent); })()`));
  await o.ev(`document.getElementById('mypMy').value = '白湯を飲んだ'; document.getElementById('mypMyAdd').click()`); await o.wt(300);
  c('③ 2こ足すと、足す欄は消える', !(await o.ev(`!!document.getElementById('mypMy')`)));
  await o.ev(`document.querySelector('#mypQs [data-del="my2"]').click()`); await o.wt(300);
  c('③ 消すと、また足せる', !!(await o.ev(`!!document.getElementById('mypMy')`)) && !(await o.ev(`!!document.querySelector('#mypQs input[value="my2"]')`)));
  await o.ev(`document.querySelector('#mypQs [data-q="my1"][data-s="pm"]').click()`); await o.wt(100);
  await o.page.screenshot({ path: OUT + '/ckpl216_setup.png', fullPage: true });
  await o.ev(`document.getElementById('mypGo').click()`); await o.wt(800);
  const pl = JSON.parse(await o.ev(`JSON.stringify(window.__FBDATA['cards/${TA}/plan/me'])`));
  c('保存：qs に supp と supp~bed・water3・my1', ['supp', 'supp~bed', 'water3', 'my1'].every(k => pl.qs.indexOf(k) >= 0) && pl.qs.length === 4, JSON.stringify(pl.qs));
  c('保存：量（amt.water3 = 2）・自分のクエスト（my1）', pl.amt && pl.amt.water3 === 2 && pl.my && pl.my.length === 1 && pl.my[0].t === '夜のサプリをとった', JSON.stringify(pl));
  c('保存：時間（supp は朝・2つ目はキーに付ける）', pl.when.supp === 'am', JSON.stringify(pl.when));
  await o.ev(`document.querySelector('#uaTabs [data-tab="today"]').click()`); await o.wt(400);
  const tl = await o.ev(`[].map.call(document.querySelectorAll('#uaToday .tl-q'), function(x){ return x.getAttribute('data-uq') + ':' + x.querySelector('.tl-b > span').textContent; }).join('|')`);
  c('今日：サプリが朝と寝る前の2回・水を2L・自分のクエスト', /supp:いつものサプリメントをとった/.test(tl) && /supp~bed:いつものサプリメントをとった/.test(tl) && /water3:水を2L飲んだ/.test(tl) && /my1:夜のサプリをとった/.test(tl) && tl.split('|').length === 4, tl);
  await o.ev(`document.querySelector('#uaToday [data-uq="supp~bed"]').click()`); await o.wt(600);
  const d2 = JSON.parse(await o.ev(`JSON.stringify(window.__FBDATA['cards/${TA}/plan/me'])`)).days[T] || [];
  c('寝る前のサプリだけチェックできる（朝の分はまだ）', d2.indexOf('supp~bed') >= 0 && d2.indexOf('supp') < 0, JSON.stringify(d2));
  c('今日：1 / 4', /1\s*\/\s*4/.test(await o.ev(`document.querySelector('#uaToday .td-qh').textContent`)));
  await o.page.screenshot({ path: OUT + '/ckpl216_today.png', fullPage: true });
  c('エラーなし', !o.errs.length, o.errs.join(' / '));
  c('APP_VER v216 以上', (+(H.match(/var APP_VER = 'v(\d+)';/) || [0, 0])[1]) >= 216);
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('exception ' + e.message); process.exit(1); });

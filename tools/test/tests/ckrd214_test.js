// 受付 v214：N Beauty の作り直し（架空データ）
//   タブ4つ（今日・きろく・なかま・me）・「今日」は3つのかたまり（美容ポイント／時間の順のクエスト／今日の1分・次のDAY）・
//   きろく（おやすみ券の説明・次のごほうび）・me（あなたのPRYSMスコア・プランを変える）・100点キープ・ジェッ子ちゃんのことば
const path = require('path'), fs = require('fs');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const pad = n => (n < 10 ? '0' : '') + n, ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const care = () => { const d = new Date(); if (d.getHours() < 2) d.setDate(d.getDate() - 1); return d; };
const day = n => { const d = care(); d.setDate(d.getDate() + n); return ymd(d); };
const TA = '0123456789abcdef0123456789abcdef', UA = 'u17620000000001', T = day(0);
const card = (x) => Object.assign({ kind: 'user', no: UA, name: '見本 はなこ', union: 'ANTARES', active: true, visits: 2 }, x || {});
const plan = (x) => Object.assign({ course: 'yuragi', why: '夏までにきれいになりたい', qs: ['am', 'pm', 'moist'], when: { am: 'am', pm: 'bed', moist: 'bed' }, lvl: 'std', wk: 4, ob: 1, start: day(-30), days: {}, atMs: 1 }, x || {});
const base = (x) => Object.assign({ ['cards/' + TA]: card(), ['cardClaims/' + UA]: { t: TA } }, x || {});
(async () => {
  const H = fs.readFileSync(P.R + '/checkin/index.html', 'utf8');
  const L = (H.match(/var CK_PAL_LINES = \{[\s\S]*?\n\};/) || [''])[0];
  const n = (L.match(/'([^']{6,})'/g) || []).filter(x => !/^'\d{4}-\d{4}'$/.test(x)).length;
  c('ジェッ子ちゃんのことばは140文以上（' + n + '）', n >= 140);
  c('ことばは効果をうたわない', !!L && !/治る|治った|効く|効果|やせ|痩せ|改善|病気|薬|シミが消|若返/.test(L));
  const b = await P.browser();
  // ① 「今日」：20日続けた（10日目から100点・今日で11日）→ 100点キープ・きろく・me
  {
    const ds = {}; for (let i = 0; i <= 19; i++) ds[day(-i)] = ['am', 'pm', 'moist'];
    const data = base({ ['cards/' + TA]: card({ pz_e1: { v: 520, d: day(-40), ev: 'DAY', at: 1 }, pz_e2: { v: 580, d: day(-10), ev: 'DAY', at: 2 } }), ['cards/' + TA + '/plan/me']: plan({ days: ds }) });
    const les = {}; for (let i = 0; i <= 19; i++) les[day(-i)] = 1;
    const LES = `localStorage.setItem('bci_les_${TA}', '${JSON.stringify(les)}')`;
    for (const dark of [false, true]) {
      const sx = dark ? '_d' : '';
      const o = await P.open(b, { dark, hash: '#c=' + TA, data, wait: 3000, init: LES });
      await o.page.addStyleTag({ content: '#toast{display:none!important}' });
      c('タブは4つ：今日・きろく・なかま・me' + (dark ? '（ダーク）' : ''), (await o.ev(`[].map.call(document.querySelectorAll('#uaTabs [data-tab]'), function(b){ return b.textContent; }).join('|')`)) === '今日|きろく|なかま|me');
      const tx = await o.ev(`document.getElementById('uaToday').innerText`);
      c('今日：美容ポイントが大きな数字（100 / 100）・100点キープ11日目', /今日の美容ポイント[\s\S]{0,14}?100\s*\/ 100/.test(tx) && /100点キープ 11日目/.test(tx), tx.slice(0, 200));
      c('今日：クエストは時間の順（朝 → 寝る前）', (await o.ev(`[].map.call(document.querySelectorAll('#uaToday .tl-q small'), function(x){ return x.textContent.replace(/いま|まずはこれ/g, ''); }).join(',')`)) === '朝,寝る前,寝る前');
      c('今日：下に今日の1分と次のDAY', (await o.ev(`document.querySelectorAll('#uaToday .td-row > *').length`)) === 2 && /今日の1分/.test(tx) && /次のDAYまで/.test(tx));
      c('今日：週の目標・7日の棒は「今日」に出ない', !(await o.ev(`!!document.querySelector('#uaToday .td-wk, #uaToday .td-bars')`)));
      if (!dark) {
        const s1 = await o.ev(`document.getElementById('tdSayT').textContent`);
        let s2 = s1; for (let i = 0; i < 4 && s2 === s1; i++) { await o.ev(`document.getElementById('tdSay').click()`); await o.wt(100); s2 = await o.ev(`document.getElementById('tdSayT').textContent`); }
        c('ジェッ子ちゃんを押すと、別のことば', s2 && s2 !== s1, s1 + ' → ' + s2);
        c('出したことばは端末に覚える（7日は同じのを出さない）', /\d{4}-\d{2}-\d{2}/.test(await o.ev(`localStorage.getItem('bci_pal_seen')`)));
      }
      await o.page.screenshot({ path: OUT + '/ckrd214_today' + sx + '.png', fullPage: true });
      await o.page.click('#uaTabs [data-tab="plan"]'); await o.wt(400);
      const rc = await o.ev(`document.getElementById('uaRec').innerText`);
      c('きろく：7日の美容ポイント・今週の目標', /この7日の美容ポイント/.test(rc) && (await o.ev(`document.querySelectorAll('#uaRec .td-bars i').length`)) === 7 && /今週の目標/.test(rc), rc.slice(0, 200));
      c('きろく：おやすみ券の説明（T-019）', /おやすみ券/.test(rc) && /途切れない/.test(rc) && /毎週月曜に1枚/.test(rc), rc);
      c('きろく：次のごほうび（21日連続まで あと1日・100点を30日キープまで あと19日）', /次のごほうび/.test(rc) && /21日連続 まで あと1日/.test(rc) && /100点を30日キープ まで あと19日/.test(rc), rc);
      c('バッジ：100点を7日キープ・14日連続がついた・21日連続はまだ', await o.ev(`(function(){ var on = [].filter.call(document.querySelectorAll('#mpArea .mp-bd span'), function(s){ return /100点を7日キープ/.test(s.textContent); })[0], q = function(re){ return [].filter.call(document.querySelectorAll('#mpArea .mp-bd span'), function(s){ return re.test(s.textContent); })[0]; }, s14 = q(/14日連続/), s21 = q(/21日連続/); return !!on && on.classList.contains('on') && !!s14 && s14.classList.contains('on') && !!s21 && !s21.classList.contains('on'); })()`));
      await o.page.screenshot({ path: OUT + '/ckrd214_rec' + sx + '.png', fullPage: true });
      await o.page.click('#uaTabs [data-tab="me"]'); await o.wt(400);
      const pz = await o.ev(`document.getElementById('pzArea').innerText`);
      c('me：あなたのPRYSMスコア 580・前回から +60（タイプの名前は出さない）', /あなたのPRYSMスコア/.test(pz) && /580/.test(pz) && /\+60/.test(pz) && !/あなたは/.test(pz), pz);
      c('me：見出しは「me」・プランを変える・なりたい私・受付のQR', (await o.ev(`document.querySelector('#uaApp .ua-pg[data-p="me"] .ua-ttl').textContent`)) === 'me' && /プランを変える[\s\S]*なりたい私[\s\S]*受付のQR/.test(await o.ev(`document.getElementById('uaMeList').innerText`)));
      await o.page.screenshot({ path: OUT + '/ckrd214_me' + sx + '.png', fullPage: true });
      if (!dark) {
        await o.ev(`document.getElementById('meEdit').click()`); await o.wt(400);
        c('プランを変えるを押すと、プランの画面が開く', !!(await o.ev(`!!document.getElementById('mypWk')`)));
        await o.ev(`document.getElementById('modalHost').innerHTML = ''`); await o.wt(200);
        await o.ev(`document.querySelector('#uaMeList [data-go="qr"]').click()`); await o.wt(300);
        c('受付のQRを押すと、受付のQRの画面', (await o.ev(`document.querySelector('#uaApp .ua-pg.on').getAttribute('data-p')`)) === 'qr');
      }
      c('エラーなし' + (dark ? '（ダーク）' : ''), !o.errs.length, o.errs.join(' / '));
      await o.ctx.close();
    }
  }
  // ② まだ測っていない・今日まだ0こ
  {
    const data = base({ ['cards/' + TA + '/plan/me']: plan({ days: { [day(-1)]: ['am'] } }) });
    const o = await P.open(b, { hash: '#c=' + TA, data, wait: 3000 });
    const tx = await o.ev(`document.getElementById('uaToday').innerText`);
    c('今日まだ：0 / 100・昨日の点数', /今日の美容ポイント[\s\S]{0,14}?0\s*\/ 100/.test(tx) && /昨日は\s*\d+\s*点/.test(tx), tx.slice(0, 200));
    c('100点キープは出ない', !/100点キープ/.test(tx));
    c('まだ測っていない：「DAY で測ると、スコアがわかります」', /あなたのPRYSMスコア/.test(await o.ev(`document.getElementById('pzArea').innerText`)));
    c('エラーなし（まだ）', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  c('APP_VER v214 以上', (+(H.match(/var APP_VER = 'v(\d+)';/) || [0, 0])[1]) >= 214);
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('exception ' + e.message); process.exit(1); });

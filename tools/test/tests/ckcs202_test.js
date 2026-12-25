// 受付 v202：相談を受けるスタッフの得意分野を自由に足す（架空データ）
//   ① スタッフ側：「ほかの分野を足す」に入れて「＋ 足す」→ チップが増えて選ばれる → 保存で tags に入る・効果をうたう言葉はだめ
//   ② お客さん側：分野の絞り込みに自由な分野が出る・相談の分野に選べて topic に入る
const path = require('path');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const TA = '0123456789abcdef0123456789abcdef', UA = 'u17620000000001';
const user = (name) => ({ name, union: 'REVE', unionSelectedV2: true, status: 'active', email: name.length + '@example.com', privacy: { ver: '2026-10', at: '2026-10-01T00:00:00Z' } });
(async () => {
  const b = await P.browser();
  {
    const data = { 'checkinUnions/REVE': { name: 'REVE', unionAdmins: ['ad1'] }, 'checkinConfig/beauty': { testers: [], un: { REVE: { on: true } } },
      'users/ad1': user('見本 かんり'), 'users/mem1': user('見本 りな') };
    const o = await P.open(b, { uid: 'ad1', hash: '#beauty', data, wait: 2800 });
    await o.page.addStyleTag({ content: '#toast,#rnPopOv,#gxHint{display:none!important}' });
    await o.ev(`document.querySelector('#byTabs [data-byt="dm"]').click()`); await o.wt(400);
    await o.ev(`document.getElementById('btCsAdd').click()`); await o.wt(500);
    await o.ev(`[].filter.call(document.querySelectorAll('#csWho label'), function(l){ return /りな/.test(l.textContent); })[0].querySelector('input').click()`);
    await o.ev(`document.querySelector('#csTags [data-v="skin"]').click()`);
    await o.page.fill('#csTagNew', 'シミが治るケア'); await o.ev(`document.getElementById('csTagAdd').click()`);
    c('① 効果をうたう言葉の分野は足せない', !(await o.ev(`!!document.querySelector('#csTags [data-v="シミが治るケア"]')`)));
    await o.page.fill('#csTagNew', '毛穴ケア'); await o.ev(`document.getElementById('csTagAdd').click()`);
    c('① 足した分野のチップが出て、選ばれている', await o.ev(`!!document.querySelector('#csTags [data-v="毛穴ケア"].on')`) && (await o.ev(`document.getElementById('csTagNew').value`)) === '');
    await o.page.fill('#csTagNew', 'スキンケア'); await o.ev(`document.getElementById('csTagAdd').click()`);
    c('① 決まった分野と同じ言葉は、同じものとして扱う', (await o.ev(`document.querySelectorAll('#csTags button').length`)) === 5);
    await o.page.fill('#csBio', '毛穴のケアならおまかせください');
    await o.page.locator('.modal').screenshot({ path: OUT + '/ckcs202_add.png' });
    await o.ev(`document.getElementById('csGo').click()`); await o.wt(500);
    const s1 = JSON.parse(await o.ev(`JSON.stringify(window.__FBDATA['ckCs/REVE/s/mem1'] || null)`));
    c('① 保存：tags に決まった分野と自由な分野', s1 && s1.tags.join() === 'skin,毛穴ケア', JSON.stringify(s1));
    c('① 一覧に「毛穴ケア」', /毛穴ケア/.test(await o.ev(`document.getElementById('btCs').innerText`)));
    await o.ev(`document.getElementById('btCsAdd').click()`); await o.wt(500);
    c('① 次にスタッフを足す時も、足した分野を選べる', await o.ev(`!!document.querySelector('#csTags [data-v="毛穴ケア"]:not(.on)')`));
    c('エラーなし（スタッフ）', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  {
    const data = { ['cards/' + TA]: { kind: 'user', no: UA, name: '見本 はなこ', union: 'REVE', active: true, visits: 2 }, ['cardClaims/' + UA]: { t: TA }, ['ckBind/' + TA]: { uids: ['dev-1'], by: 'self', at: 1 },
      'checkinConfig/beauty': { csNos: [UA] },
      'ckCs/REVE/s/st1': { name: '見本 りな', tags: ['skin', '毛穴ケア'], bio: '', off: false, ord: 1 }, 'ckCs/REVE/s/st2': { name: '見本 まい', tags: ['inner'], bio: '', off: false, ord: 2 } };
    const o = await P.open(b, { hash: '#c=' + TA, data, wait: 2800, init: 'window.__FBANON = "dev-1";' });
    await o.page.addStyleTag({ content: '#toast{display:none!important}' });
    await o.page.click('#uaTabs [data-tab="friends"]'); await o.wt(200);
    await o.page.click('#uaSegCs'); await o.wt(300);
    await o.ev(`document.getElementById('csNew').click()`); await o.wt(500);
    c('② 分野の絞り込みに「毛穴ケア」', await o.ev(`!!document.querySelector('#csFlt [data-v="毛穴ケア"]')`));
    await o.ev(`document.querySelector('#csFlt [data-v="毛穴ケア"]').click()`); await o.wt(200);
    c('② 毛穴ケアで絞ると、りなさんだけ', (await o.ev(`document.querySelectorAll('.cs-st').length`)) === 1 && /見本 りな/.test(await o.ev(`document.querySelector('.cs-st').textContent`)) && /毛穴ケア/.test(await o.ev(`document.querySelector('.cs-st').textContent`)));
    await o.page.screenshot({ path: OUT + '/ckcs202_pick.png' });
    await o.ev(`document.querySelectorAll('.cs-st')[0].click()`); await o.wt(300);
    await o.ev(`document.querySelector('#csTp [data-v="毛穴ケア"]').click()`);
    await o.page.fill('#csTx', '小鼻の毛穴が気になります。');
    await o.ev(`document.getElementById('csGo').click()`); await o.wt(600);
    const keys = await o.ev(`Object.keys(window.__FBDATA).filter(function(k){ return /^ckDm\\/[^/]+$/.test(k); })`);
    const th = JSON.parse(await o.ev(`JSON.stringify(window.__FBDATA['${keys[0]}'] || null)`));
    c('② 相談の分野（topic）に「毛穴ケア」', th && th.topic === '毛穴ケア', JSON.stringify(th));
    c('エラーなし（お客さん）', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

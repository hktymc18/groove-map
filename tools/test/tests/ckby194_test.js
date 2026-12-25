// 受付 v194：Beauty スタッフ（#beauty）とリーダー（架空データ）
//   #beauty：名前とアイコンが「Beauty スタッフ」・受付のタブはしまう・下のタブ（今日・相談・ラウンジ・お客さん・設定）で分ける
//   役割が1つだけの人（相談を受けるスタッフだけ）はタブを出さない・役割がない人には案内
//   リーダー：Beauty を使える・「🌸 DAY HOST」を決められる
const path = require('path');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const user = (name, x) => Object.assign({ name, union: 'REVE', unionSelectedV2: true, status: 'active', email: name.length + '@example.com', privacy: { ver: '2026-10', at: '2026-10-01T00:00:00Z' } }, x || {});
const base = () => ({ 'checkinUnions/REVE': { name: 'REVE', leaders: ['ld1'], dayStaff: ['host1'] }, 'checkinConfig/beauty': { testers: ['ld1', 'host1'] },
  'users/ld1': user('見本 けい'), 'users/host1': user('見本 りな'), 'users/cs1': user('見本 さら'), 'users/mem1': user('見本 めむ'),
  'ckCs/REVE/s/cs1': { name: '見本 さら', tags: ['body'], bio: '', off: false, ord: 1 } });
(async () => {
  const b = await P.browser();
  const open = async (uid, hash) => { const o = await P.open(b, { uid, hash, data: base(), wait: 2800 }); await o.page.addStyleTag({ content: '#toast,#rnPopOv,#gxHint{display:none!important}' }); await o.wt(600); return o; };
  {
    const o = await open('ld1', '#beauty');
    c('名前とアイコンが「Beauty GS」', (await o.ev(`document.title`)) === 'Beauty GS' && (await o.ev(`document.querySelector('meta[name="apple-mobile-web-app-title"]').content`)) === 'Beauty GS' && /icon-beauty-180/.test(await o.ev(`(document.querySelector('link[rel="apple-touch-icon"]')||{}).href||''`)));
    c('受付のタブ（受付・名簿など）はしまう', (await o.ev(`getComputedStyle(document.querySelector('nav button[data-pane="pKiosk"]')).display`)) === 'none');
    c('Beauty の画面が出ている', await o.ev(`document.getElementById('pBeauty').classList.contains('on')`));
    const tabs = await o.ev(`document.getElementById('byTabs') && !document.getElementById('byTabs').hidden ? document.getElementById('byTabs').innerText : ''`);
    c('リーダー：下のタブ（今日・ラウンジ・お客さん・設定）', /今日/.test(tabs) && /ラウンジ/.test(tabs) && /お客さん/.test(tabs) && /設定/.test(tabs), tabs);
    c('「今日」のタブの時は、ラウンジの箱は出ない', (await o.ev(`document.getElementById('btLg').hidden`)) === true && (await o.ev(`document.getElementById('btTodo').hidden`)) === false);
    await o.page.screenshot({ path: OUT + '/ckby194_today.png' });
    await o.ev(`document.querySelector('#byTabs [data-byt="set"]').click()`); await o.wt(400);
    c('「設定」のタブ：🌸 DAY HOST（リーダーも決められる）', (await o.ev(`document.getElementById('btHost').hidden`)) === false && /DAY HOST：1人/.test(await o.ev(`document.getElementById('btHost').innerText`)));
    await o.page.screenshot({ path: OUT + '/ckby194_set.png' });
    await o.ev(`document.getElementById('btHostGo').click()`); await o.wt(700);
    c('DAY HOST を決める画面が開く', /DAY HOST/.test(await o.ev(`(document.querySelector('.modal')||{}).innerText||''`)));
    c('エラーなし（リーダー）', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  {
    const o = await open('cs1', '#beauty');
    c('相談を受けるスタッフだけ：タブは出さず、相談の画面だけ', (await o.ev(`!document.getElementById('byTabs') || document.getElementById('byTabs').hidden`)) && !!(await o.ev(`!!document.getElementById('btCs')`)));
    await o.page.screenshot({ path: OUT + '/ckby194_cs.png' });
    c('エラーなし（相談スタッフ）', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  {
    const o = await open('mem1', '#beauty');
    c('役割がない人：「まだ役割がありません」', /まだ役割がありません/.test(await o.ev(`document.getElementById('btBody').innerText`)));
    await o.ctx.close();
  }
  {
    const o = await open('ld1', '');
    c('ふつうの受付：リーダーにも「💜 Beauty」タブ・下のタブは出さない', !(await o.ev(`document.querySelector('nav button[data-pane="pBeauty"]').classList.contains('hide')`)) && !(await o.ev(`!!document.getElementById('byTabs')`)) && (await o.ev(`document.title`)) !== 'Beauty スタッフ');
    await o.ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

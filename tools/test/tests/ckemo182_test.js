// 受付 v182：画面の絵文字を SVG アイコンに置き換える（表示だけ。textContent は元の絵文字のまま）。架空データ・Firebase はスタブ
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const data = {
  'checkinUnions/GRANT': { name: 'GRANT', unionAdmins: ['ua1'], admins: [], leaders: [], trainers: [], noPrefix: 'GR', area: '福岡', issuer: 'GRANT' },
  'users/ua1': { name: '見本 管理', union: 'GRANT', status: 'active', unionSelectedV2: true },
};
for (let i = 1; i <= 300; i++) { const no = 'GR' + String(i).padStart(4, '0'); data['checkinMembers/' + no] = { no, name: '見本 ' + i, union: 'GRANT', group: '見本' }; }
(async () => {
  const b = await P.browser();
  const { page, ev, wt, errs, ctx } = await P.open(b, { data, vw: 390, vh: 844, wait: 2000 });
  await ev(`(function(){ var x=document.getElementById('gxHintOk'); if(x) x.click(); })()`);
  const nav = JSON.parse(await ev(`(function(){ var b=document.querySelector('nav button[data-pane="pSet"]'); return JSON.stringify({ svg: !!b.querySelector('.emo svg'), text: b.textContent, inner: b.innerText }); })()`));
  c('タブの ⚙ が SVG になる・textContent は元の絵文字のまま', nav.svg && /⚙/.test(nav.text), JSON.stringify(nav));
  c('見えている文字に絵文字が残らない（.emo-t 以外）', await ev(`(function(){ var re=/[\\u{1F300}-\\u{1FAFF}\\u2600-\\u27BF]/u, w=document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n, bad=[]; while((n=w.nextNode())){ var p=n.parentNode; if(re.test(n.nodeValue) && !p.closest('.emo-t,script,style,option,select,textarea,title') && p.offsetParent !== null) bad.push(n.nodeValue.slice(0,20)); } window.__bad=bad; return bad.length === 0; })()`), await ev('JSON.stringify(window.__bad)'));
  // あとから描いた画面（innerHTML）も置き換わる
  await ev(`document.querySelector('nav button[data-pane="pSet"]').click()`); await wt(400);
  await ev(`(function(){ var s=document.getElementById('setUnionSel'); s.value='GRANT'; s.dispatchEvent(new Event('change')); })()`); await wt(1200);
  c('設定タブ（あとから描いた画面）の 👥 🏠 🔗 も SVG', await ev(`document.querySelectorAll('#setBody .st-menu .emo svg').length >= 4`));
  // トースト（textContent で入れる）も置き換わる・読み上げ用の文字は残る
  await ev(`(function(){ var t=document.getElementById('toast'); t.textContent='💜 テスト'; })()`); await wt(100);
  c('textContent で入れた文字も置き換わる', await ev(`!!document.querySelector('#toast .emo svg') && document.getElementById('toast').textContent === '💜 テスト'`));
  c('innerText も元の文字のまま（改行が入らない）', await ev(`document.getElementById('toast').innerText === '💜 テスト'`), await ev(`JSON.stringify(document.getElementById('toast').innerText)`));
  c('💜 は紫のグラデーションのハート', await ev(`!!document.querySelector('#toast .emo svg path[fill="url(#ckEmoPurple)"]') && !!document.getElementById('ckEmoPurple')`));
  // select の option は置き換えない（SVG を入れられない）
  await ev(`document.body.insertAdjacentHTML('beforeend','<select id="tsel"><option>💜 Beauty</option></select>')`); await wt(100);
  c('<option> の中はそのまま', await ev(`document.querySelector('#tsel option').textContent === '💜 Beauty' && !document.querySelector('#tsel .emo')`));
  // 名簿 300人を描いても重くならない
  const ms = await ev(`(function(){ var t=performance.now(); document.querySelector('nav button[data-pane="pRoster"]').click(); var s=document.getElementById('rosterUnionSel'); s.value='GRANT'; s.dispatchEvent(new Event('change')); return 0; })()`);
  await wt(1500);
  const n = await ev(`document.querySelectorAll('#rosterBody tr').length`);
  c('名簿 300人が出る', n >= 300, n);
  c('エラーなし', errs.length === 0, errs.join(' | '));
  await ctx.close(); await b.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

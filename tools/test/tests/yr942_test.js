// v942：ロードマップのマイルストーンの「F」を「フロント数」に。③の「⚙ 設定」を押すと、計算の設定が見出しのすぐ下に開く（架空のデータ）
const T = require('../lib/head.js')();
const { w, c, sleep, setWH, $, $$ } = T;
T.run(async () => {
  T.login(); setWH(1440, 900); w._uxSync && w._uxSync();
  const ms = [{ id: 'r', lastName: '架空', firstName: '一郎', title: 'ゴールド', parentId: '', mapType: 'both', ptCurrent: 1500 }];
  for (let i = 0; i < 16; i++) ms.push({ id: 'x' + i, lastName: '見本' + i, firstName: '太', title: i < 2 ? 'BR' : 'B1', parentId: i < 4 ? 'r' : 'x' + (i % 4), mapType: 'both' });
  w.state.members = ms; w.switchView('plan'); await sleep(30);
  w._p2().next = { title: 'EMERALD', tm: true, inc: 0, deadline: w._p2YmAdd(w._p2Ym(0), 6) };
  w.p2Go('year'); await sleep(40);
  const lbs = $$('.yr-g .rl').map((x) => x.textContent.trim()).filter(Boolean);
  c('左の見出しは「月・逆算・フロント数」（F ではない）', lbs.join('|') === '月|逆算|フロント数', lbs.join('|'));
  const css = [...w.document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
  c('見出しの列は「フロント数」が入る幅（58px）', /\.yr-g\{display:grid;grid-template-columns:58px /.test(css));
  c('「フロントは ○ までに ○人」は（必要なフロントBR − 今）× 1.5人で1本・締め切りはLOIの月', (() => { const C = w._p2YrCalc(); return C.needFr === Math.ceil(C.needBR * C.ratio - 1e-9) && C.dlF === w._p2YmAdd(C.dl, -4); })());
  c('設定はふだん隠す', !$('.yr-sp'));
  w.p2YrSetTgl(); await sleep(20);
  const sec = $('.yr-sp') && $('.yr-sp').closest('.yr-sec');
  const kids = sec ? [...sec.children].map((x) => x.className) : [];
  c('⚙ 設定を押すと、見出しのすぐ下（表より上）に計算の設定が出る', kids[0] === 'yr-h' && kids[1] === 'yr-sp', kids.join('|'));
  c('設定の中身は今までどおり4行', $$('.yr-sp .yr-sr').length === 4);
  w.p2YrSetTgl(); await sleep(20);
  c('もう一度押すと閉じる', !$('.yr-sp'));
});

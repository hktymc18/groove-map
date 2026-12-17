// v951：手帳の線（月のカレンダー）。新機能のテスト「calrule」が出ている人だけ、カレンダー設定でオン・オフ。線は予定の段（スマホ8・PC6）と同じ数（架空のデータ）
const T = require('../lib/head.js')();
const { w, c, sleep, setWH, $, $$ } = T;
T.run(async () => {
  T.login(); setWH(390, 844); w._uxSync && w._uxSync();
  try { w.localStorage.removeItem('gm_calRule'); } catch (e) {}
  const me = w.currentUser.uid;
  w._featCfg = {};
  w.switchView('events'); w.setEventsMode('calendar'); await sleep(60);
  const grid = () => w.document.getElementById('evCalGrid');
  const wk = () => grid().children.length; // 月の週の数（4〜6）
  const want = (b) => String(wk() < 6 ? Math.round(b * 6 / wk()) : b); // v954：5週・4週の月は段を増やして、6週の月と同じ間かくに
  const slots = () => $$('#evCalGrid .ev-cell')[10].querySelectorAll('.ev-cell-bars > .ev-slot').length;
  c('機能が出ていない人：線は出ない', !grid().classList.contains('ruled'));
  w.openCalSettings(); await sleep(30);
  c('機能が出ていない人：設定にも出ない', !!$('#calSetOv') && !/手帳の線/.test($('#calSetOv').textContent));
  w.closeCalSettings && w.closeCalSettings(); await sleep(260);
  // 先に見られる人に入れる
  w._featCfg = { calrule: { on: false, testers: [me] } };
  w.renderCalendar(); await sleep(30);
  c('先に見られる人：最初からオンで線が出る', grid().classList.contains('ruled'));
  c('線の数＝予定の段の数（スマホは6週の月で8・5週は10・4週は12）', grid().style.getPropertyValue('--rn') === want(8) && slots() <= +want(8), wk() + '週 ' + grid().style.getPropertyValue('--rn'));
  const css = [...w.document.querySelectorAll('style')].map((s) => s.textContent).join('\n') + w.document.documentElement.innerHTML;
  c('線は段の高さ（マス ÷ 段の数）ごとの薄い線', /\.ev-cal-grid\.ruled \.ev-cell-bars::before\{[^}]*background-image:linear-gradient\(to bottom,transparent calc\(100% - 1px\)/.test(css));
  c('v953：一番下の段の線は引かない（線を引く所は、上から 段の数−1 段分・1段の高さはそのまま）', /height:calc\(100% \* \(var\(--rn,8\) - 1\) \/ var\(--rn,8\)\)/.test(css) && /background-size:100% calc\(100% \/ \(var\(--rn,8\) - 1\)\)/.test(css));
  c('v953：線は予定の帯の下（帯が隠れない）', /\.ev-cal-grid\.ruled \.ev-cell-bars\{position:relative;z-index:0\}/.test(css) && /::before\{[^}]*z-index:-1/.test(css));
  w.openCalSettings(); await sleep(30);
  c('設定に「手帳の線」とテスト中の印', /手帳の線/.test($('#calSetOv').textContent) && /テスト中/.test($('#calSetOv').textContent));
  w.setCalRule(false); await sleep(30);
  c('オフにすると線が消える・端末に覚える', !grid().classList.contains('ruled') && w.localStorage.getItem('gm_calRule') === '0');
  w.setCalRule(true); await sleep(30);
  c('オンに戻すと線が出る', grid().classList.contains('ruled'));
  w.closeCalSettings && w.closeCalSettings(); await sleep(260);
  // 6週の月でも段の数は同じ（段の高さに合わせて線も縮む）
  w.calShiftMonth(1); await sleep(40);
  c('次の月も、線の数は週の数に合わせた段と同じ', grid().classList.contains('ruled') && grid().style.getPropertyValue('--rn') === want(8), wk() + '週 ' + grid().style.getPropertyValue('--rn'));
  // 6週・5週の両方を確かめる（どちらかになるまで月を進める）
  const seen = {}; for (let i = 0; i < 14 && !(seen[5] && seen[6]); i++) { seen[wk()] = grid().style.getPropertyValue('--rn'); w.calShiftMonth(1); await sleep(15); }
  c('v954：6週の月は8段・5週の月は10段（スマホ・段の間かくがそろう）', seen[6] === '8' && seen[5] === '10', JSON.stringify(seen));
  w.setCalRule(false); await sleep(20);
  c('v954：線がオフなら、5週の月も今まで通り8段', grid().style.getPropertyValue('--rn') === '8' && slots() === 8);
  w.setCalRule(true); await sleep(20);
  w.closeCalSettings && w.closeCalSettings(); await sleep(260);
  // 全員に公開
  w._featCfg = { calrule: { on: true, testers: [] } }; w.renderCalendar(); await sleep(20);
  c('全員に公開でも出る', grid().classList.contains('ruled'));
  // PC は 6段
  setWH(1440, 900); w._uxSync && w._uxSync(); w.renderCalendar(); await sleep(60);
  c('PC：線の数は PC の段の数（6週の月で6・5週は7）', w.isPCMode() ? grid().style.getPropertyValue('--rn') === want(6) : true, wk() + '週 ' + grid().style.getPropertyValue('--rn'));
});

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
  c('機能が出ていない人：線は出ない', !grid().classList.contains('ruled'));
  w.openCalSettings(); await sleep(30);
  c('機能が出ていない人：設定にも出ない', !!$('#calSetOv') && !/手帳の線/.test($('#calSetOv').textContent));
  w.closeCalSettings && w.closeCalSettings(); await sleep(260);
  // 先に見られる人に入れる
  w._featCfg = { calrule: { on: false, testers: [me] } };
  w.renderCalendar(); await sleep(30);
  c('先に見られる人：最初からオンで線が出る', grid().classList.contains('ruled'));
  c('線の数＝予定の段の数（スマホ 8）', grid().style.getPropertyValue('--rn') === '8' && $$('#evCalGrid .ev-cell')[10].querySelectorAll('.ev-cell-bars > .ev-slot').length <= 8);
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
  c('次の月（週の数が変わっても）線の数は段と同じ 8', grid().classList.contains('ruled') && grid().style.getPropertyValue('--rn') === '8');
  // 全員に公開
  w._featCfg = { calrule: { on: true, testers: [] } }; w.renderCalendar(); await sleep(20);
  c('全員に公開でも出る', grid().classList.contains('ruled'));
  // PC は 6段
  setWH(1440, 900); w._uxSync && w._uxSync(); w.renderCalendar(); await sleep(60);
  c('PC：線の数は 6（PCの段の数）', w.isPCMode() ? grid().style.getPropertyValue('--rn') === '6' : true, grid().style.getPropertyValue('--rn'));
});

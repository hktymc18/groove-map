// v933：予定の件名に入れた絵文字が消えない（今までは画面の絵文字を線画に変える仕組みが、件名の絵文字も消していた）。架空のデータだけ
const T = require('../lib/head.js')();
const { w, c, sleep } = T;
T.run(async () => {
  T.login();
  const d0 = w.evYmd(new w.Date());
  const TT = '🎂見本さん誕生日😀📅';
  w.state.events = [{ id: 'e1', date: d0, time: '20:00', endTime: '21:00', title: TT, type: 'event', memberIds: [], createdAt: d0 + 'T00:00:00' },
    { id: 'e2', date: d0, title: '🍻見本の飲み会', type: 'event', allDay: true, memberIds: [], createdAt: d0 + 'T00:00:00' }];
  const txt = (el) => (el ? el.textContent : '');
  console.log('=== 週表示 ===');
  w.renderWeek(); await sleep(20);
  w.emoScan(w.document.getElementById('wkvCanvas'));
  const wk = w.document.querySelector('#wkvCanvas .dayv-ev[data-eid="e1"]');
  c('週表示の件名に絵文字が残る（🎂・😀・📅 そのまま）', txt(wk).indexOf(TT) >= 0, txt(wk));
  c('件名の 📅 を線画のアイコンに変えない', wk && !wk.querySelector('.uem svg'));
  console.log('=== 月表示・日表示 ===');
  const bar = w.evBarHtml(w.state.events[0], 1, false, false);
  const box = w.document.createElement('div'); box.innerHTML = bar; w.document.body.appendChild(box); w.emoScan(box);
  c('月表示のバーにも絵文字が残る', txt(box).indexOf(TT) >= 0, txt(box));
  console.log('=== 件名以外は今まで通り ===');
  const ui = w.document.createElement('div'); ui.innerHTML = '<b>📅 今日の予定 😀</b>'; w.document.body.appendChild(ui); w.emoScan(ui);
  c('アプリの見出しの 📅 は今まで通り線画になる', !!ui.querySelector('svg'));
  c('アプリの見出しの、対応表にない絵文字（😀）は今まで通り出さない', txt(ui).indexOf('😀') < 0, txt(ui));
  c('件名は本人が入れたまま保存される（消していない）', w.state.events[0].title === TT);
});

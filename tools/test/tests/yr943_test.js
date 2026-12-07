// v943：カレンダーの繰り返しに「毎年」。予定の名前は見本
const T = require('../lib/head.js')({ now: '2026-12-07T03:00:00Z' });
const { w, c, sleep, $ } = T;
T.run(async () => {
  T.login();
  w.state.events = [];
  const add = async (title, date, until) => {
    w.eaOpen({}); await sleep(30);
    w._ef.o.date = date; if ($('#efTitle')) $('#efTitle').value = title; w._ef.o.title = title; w._ef.o.time = '10:00';
    w.efRep('y'); if (until) w.efRepUntil(until); await sleep(10);
    w.efSave(); await sleep(150);
    return w.state.events.filter(e => e.title === title).map(e => e.date).sort();
  };
  c('繰り返しの選び方に「毎年」がある（新しい画面・前の画面とも）', w.EV_REP.some(x => x[0] === 'y' && x[1] === '毎年') && !!w.document.querySelector('#evRepeat option[value="y"]'));
  w.eaOpen({}); await sleep(30); w._ef.o.date = '2026-12-20';
  w.efRep('m'); const um = w._ef.o.repUntil; w.efRep('y'); const uy = w._ef.o.repUntil;
  c('「いつまで」の決まり：毎月は3か月先・毎年に変えると10年先', um === '2027-03-20' && uy === '2036-12-20', um + ' / ' + uy);
  w.efRepUntil('2030-01-01'); w.efRep('m'); w.efRep('y');
  c('自分で「いつまで」を変えたら、そのまま', w._ef.o.repUntil === '2030-01-01');
  w.efClose && w.efClose();
  const a = await add('見本さんの誕生日', '2026-12-20');
  c('毎年同じ月日に、10年分（2026〜2036年）入る', a.length === 11 && a[0] === '2026-12-20' && a[1] === '2027-12-20' && a[10] === '2036-12-20', a.join());
  const b = await add('見本の記念日', '2028-02-29', '2033-03-01');
  c('2/29 は、うるう年でない年は 2/28（うるう年は 2/29）', b.join() === '2028-02-29,2029-02-28,2030-02-28,2031-02-28,2032-02-29,2033-02-28', b.join());
  const one = w.state.events.find(e => e.title === '見本さんの誕生日' && e.date === '2027-12-20');
  c('🔁 の札は「毎年」', /毎年/.test(w._tdSeriesMark(one)), w._tdSeriesMark(one));
  console.log('=== 前の画面 ===');
  const sel = $('#evRepeat'), u = $('#evRepeatUntil'); u.value = ''; w.document.getElementById('evDate').value = '2026-12-20';
  sel.value = 'm'; w.evRepeatChanged(); const m1 = u.value; sel.value = 'y'; w.evRepeatChanged();
  c('前の画面も、毎年に変えると「繰り返し終了日」が10年先', m1 === '2027-03-20' && u.value === '2036-12-20', m1 + ' / ' + u.value);
  u.value = '2029-12-20'; u.dispatchEvent(new w.Event('change')); sel.value = 'm'; w.evRepeatChanged();
  c('前の画面も、自分で変えた日はそのまま', u.value === '2029-12-20');
});

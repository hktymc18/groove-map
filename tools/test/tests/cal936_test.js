// v936：月表示で、祝日をはさむ連日の予定（帯）に段差ができない（架空の予定）
const T = require('../lib/head.js')();
const { w, c, sleep } = T;
T.run(async () => {
  T.login();
  const E = (id, d, ed, title, t) => ({ id, date: d, endDate: ed || '', allDay: !!ed, time: t || '', title, type: 'event', memberIds: [], createdAt: d + 'T00:00:00' });
  w.state.events = [E('s2', '2027-01-11', '2027-01-12', '見本の大阪'), E('s1', '2027-01-10', '2027-01-13', '見本の長い旅'),
    E('s4', '2027-01-01', '2027-01-02', '見本の帰省'), E('e1', '2027-01-11', '', '見本PG', '15:00'), E('e2', '2027-01-12', '', '見本P&P', '20:00'),
    E('s5', '2027-01-05', '2027-01-06', '見本の家')];
  w._calScrollMode = 'h';
  w.switchView('events'); w.setEventsMode('calendar'); w._calYear = 2027; w._calMonth = 0; w.renderCalendar(); await sleep(30);
  const row = (ds, eid) => { const cell = w.document.querySelector('.ev-cell[data-ds="' + ds + '"]'); if (!cell) return -9; const slots = [...cell.querySelectorAll('.ev-cell-bars > .ev-slot')]; return slots.findIndex((s) => s.querySelector('[data-eid="' + eid + '"]')); };
  const hol = (ds) => { const cell = w.document.querySelector('.ev-cell[data-ds="' + ds + '"]'); return cell ? !!cell.querySelector('.ev-hol') : false; };
  c('1/11 は祝日（成人の日）の行がある', hol('2027-01-11') && !hol('2027-01-12'));
  c('祝日をはさむ帯（1/11〜12）は2日とも同じ段', row('2027-01-11', 's2') >= 1 && row('2027-01-11', 's2') === row('2027-01-12', 's2'), row('2027-01-11', 's2') + ' / ' + row('2027-01-12', 's2'));
  const r1 = [10, 11, 12, 13].map((d) => row('2027-01-' + d, 's1'));
  c('4日続く帯（1/10〜13）も、祝日の日を含めて同じ段', r1.every((x) => x === r1[0] && x >= 1), r1.join());
  c('帯どうしは重ならない（別の段）', row('2027-01-11', 's1') !== row('2027-01-11', 's2'));
  c('元日をはさむ帯（1/1〜2）も同じ段', row('2027-01-01', 's4') >= 1 && row('2027-01-01', 's4') === row('2027-01-02', 's4'), row('2027-01-01', 's4') + ' / ' + row('2027-01-02', 's4'));
  c('祝日が無い週の帯は今まで通り一番上（0段目）', row('2027-01-05', 's5') === 0 && row('2027-01-06', 's5') === 0);
  c('時刻の予定も消えずに出る', row('2027-01-11', 'e1') >= 0 && row('2027-01-12', 'e2') >= 0);
  c('祝日の行は一番上のまま', (() => { const cell = w.document.querySelector('.ev-cell[data-ds="2027-01-11"]'); return !!cell.querySelector('.ev-cell-bars > .ev-slot:first-child .ev-hol'); })());
});

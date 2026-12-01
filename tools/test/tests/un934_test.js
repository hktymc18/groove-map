// v934：ユニオン管理者を兼務している人は、どのユニオンの予定を出すか選べる（架空のユニオン・予定だけ）
const T = require('../lib/head.js')();
const { w, c, sleep } = T;
T.run(async () => {
  T.login();
  w.currentUser.union = '見本ユニオン'; w.currentUser.area = '福岡';
  w._admCore = ['見本ユニオン', '見本おおいた'];
  const d1 = w.evYmd(new w.Date(w.Date.now() + 3 * 86400000));
  const EV = { '見本ユニオン': [{ id: 'a1', title: '見本の定例', date: d1, time: '20:00' }], '見本おおいた': [{ id: 'b1', title: 'おおいたの勉強会', date: d1, time: '19:00' }] };
  let prefs = null; const reads = [];
  w.fsGet = (p) => Promise.resolve(/unionPrefs$/.test(p) ? (prefs ? JSON.parse(JSON.stringify(prefs)) : null) : null);
  w.fsSet = (p, d) => { if (/unionPrefs$/.test(p)) prefs = JSON.parse(JSON.stringify(d)); return Promise.resolve(); };
  w.db = Object.assign({}, w.db, { collection: (path) => { const un = (path.match(/^unions\/(.+)\/events$/) || [])[1]; const q = { where: () => q, get: () => { reads.push(un); return Promise.resolve({ empty: false, forEach: (f) => (EV[un] || []).forEach((x) => f({ id: x.id, data: () => Object.assign({}, x) })) }); } }; return q; } });
  try { w.localStorage.clear(); } catch (e) {}
  const titles = () => (w.state.events || []).filter((e) => e._union).map((e) => e.title).sort().join(',');
  console.log('=== 最初は今まで通り（両方） ===');
  w.loadUnionEvents(); await sleep(60);
  c('自分のユニオンと兼務のユニオンの予定が両方出る（今まで通り）', titles() === 'おおいたの勉強会,見本の定例', titles());
  c('両方読んでいる', reads.indexOf('見本ユニオン') >= 0 && reads.indexOf('見本おおいた') >= 0);
  console.log('=== 選ぶ画面 ===');
  w.openUnionListSheet(); await sleep(20);
  const chips = () => [...w.document.querySelectorAll('#unSheetOv .un-ch')].map((x) => (x.classList.contains('on') ? '●' : '○') + x.textContent.replace('✓ ', ''));
  c('兼務の人には「表示するユニオン」が出る（2つとも ●）', chips().join() === '●見本ユニオン,●見本おおいた', chips().join());
  const sub = w.document.querySelector('#unSheetOv').textContent;
  c('一覧の予定にユニオン名が付く', /見本おおいた・全地域/.test(sub), sub.slice(0, 200));
  console.log('=== 兼務のユニオンをオフ ===');
  w.unionToggleShow('見本おおいた'); await sleep(60);
  c('おおいたの予定がすぐ消える', titles() === '見本の定例', titles());
  c('設定に保存（自分のユニオンだけ）', prefs && JSON.stringify(prefs.uns) === '["見本ユニオン"]', JSON.stringify(prefs));
  c('画面の印もオフ', chips().join() === '●見本ユニオン,○見本おおいた', chips().join());
  reads.length = 0; try { w.localStorage.clear(); } catch (e) {}
  w.loadUnionEvents(); await sleep(60);
  c('次に開いた時も出ない・オフのユニオンは読まない', titles() === '見本の定例' && reads.indexOf('見本おおいた') < 0 && reads.indexOf('見本ユニオン') >= 0, titles() + ' / ' + reads.join());
  console.log('=== 戻す ===');
  w.unionToggleShow('見本おおいた'); await sleep(400);
  c('オンに戻すと「全部」に戻って、予定がまた出る', prefs.uns === null && titles() === 'おおいたの勉強会,見本の定例', JSON.stringify(prefs) + ' / ' + titles());
  console.log('=== 兼務していない人 ===');
  w._admCore = []; w.closeUnionSheet(); w.openUnionListSheet(); await sleep(20);
  c('兼務していない人には選ぶ所は出ない', chips().length === 0);
  w.closeUnionSheet();
});

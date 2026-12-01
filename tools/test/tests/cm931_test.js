// v931：サークルMAP（PC）の絞り込みタブ（#51 タブが消えて解除できない／#52 フレッシュに審査中の人も出る）。架空のデータだけ
const T = require('../lib/head.js')();
const { w, c, sleep, $ } = T;
T.run(async () => {
  T.login();
  const cm = w.state.currentMonth || w.currentMonthStr();
  const ago = (n) => w.addMonths(cm, -n);
  const M = (id, ln, t, o) => Object.assign({ id, lastName: ln, firstName: '見本', title: t, parentId: 'r', mapType: 'both' }, o || {});
  const ms = [M('r', '親', 'ゴールド', { parentId: '', startMonth: ago(40) }),
    M('f1', '新B1', 'B1', { startMonth: ago(1) }),            // フレッシュ（登録1ヶ月）
    M('f2', '新B3', 'B3', { startMonth: ago(3) }),            // フレッシュ
    M('q1', '審査LOI', 'LOI', { startMonth: ago(2) }),        // 審査中（フレッシュではない）
    M('q2', '審査Q2', 'Q2', { startMonth: ago(1) }),          // 審査中
    M('o1', '古B6', 'B6', { startMonth: ago(30) }),           // 登録が古い（フレッシュではない）
    M('t1', '研修', '', { trainee: true, startMonth: ago(0) }),// 研修生
    M('b1', 'BR', 'BR', { startMonth: ago(2) }),              // BR
    M('x1', '印なし', 'B2', { startMonth: ago(1), badgeMode: 'off' })]; // バッジを消した人
  const fr = ms.filter((m) => w.memberMatchesFilter(m, 'fresh')).map((m) => m.id).join();
  console.log('=== #52 フレッシュのタブ ===');
  c('フレッシュは MAP の色と同じ人だけ（登録6ヶ月以内の B 番号）', fr === 'f1,f2', fr);
  c('審査中（LOI・Q2）の人はフレッシュに入らない', !/q1|q2/.test(fr));
  c('登録が古い人・研修生・BR・バッジを消した人も入らない', !/o1|t1|b1|x1/.test(fr));
  console.log('=== #51 サークルMAPのタブ ===');
  w.state.members = ms;
  const bar = () => w.document.getElementById('pcMapCatChips');
  w._pcView = 'orbit';
  w.mapCatFilter = '';
  w.buildMapCatChips(ms);
  c('サークルMAPでタブが出ている', bar() && bar().classList.contains('show'));
  w.renderCurrentView = () => w.buildMapCatChips(w.state.members);
  w.setMapCatFilter('fresh'); await sleep(250);
  c('タブを押したあとも、タブは消えない', bar().classList.contains('show'));
  const chips = [...bar().querySelectorAll('.mc-chip')].map((x) => x.textContent);
  c('「すべて」のタブがあって解除できる', chips.some((t) => /すべて/.test(t)), chips.join('|'));
  c('タブの人数：フレッシュ 2', chips.some((t) => /フレッシュ\s*2/.test(t)), chips.join('|'));
  w.setMapCatFilter(''); await sleep(250);
  c('「すべて」で解除できる・タブは出たまま', w.mapCatFilter === '' && bar().classList.contains('show'));
  w._pcView = 'table'; w.buildMapCatChips(ms);
  c('表の画面ではタブは出さない（今まで通り）', !bar().classList.contains('show'));
  w._pcView = 'tree'; w.buildMapCatChips(ms);
  c('ツリーでは今まで通り出る', bar().classList.contains('show'));
});

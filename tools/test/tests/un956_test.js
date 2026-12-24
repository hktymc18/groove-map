// v956：新しいユニオンを NAVIGATOR と受付の両方に足す・まとめて追加・準備の状態・管理者（架空のデータ）
const T = require('../lib/head.js')();
const { w, c, sleep, setWH, $, $$ } = T;
T.run(async () => {
  T.login(); setWH(390, 844);
  const D = {
    'appConfig/unions': { list: [{ name: '見本A', upbd: '見本 一郎' }, { name: '見本B', upbd: '' }], names: ['見本A', '見本B'] },
    'checkinUnions/見本A': { name: '見本A', noPrefix: 'MA', unionAdmins: ['u1'], coreAdmins: [] }
  };
  let sets = [], fail = false;
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => D[p] && JSON.parse(JSON.stringify(D[p])) });
  const put = (p, d, o) => { sets.push([p, d]); D[p] = o && o.merge ? Object.assign({}, D[p] || {}, d) : d; };
  const doc = p => ({ path: p, get: () => fail ? Promise.reject(new Error('x')) : Promise.resolve(snap(p)), set: (d, o) => { put(p, d, o); return Promise.resolve(); }, onSnapshot: () => () => {} });
  const inCol = n => Object.keys(D).filter(k => k.indexOf(n + '/') === 0);
  const col = n => ({ get: () => { const L = inCol(n).map(snap); return Promise.resolve({ docs: L, forEach: f => L.forEach(f) }); }, doc: i => doc(n + '/' + i), where() { return this; }, onSnapshot: () => () => {} });
  const batch = () => { const q = []; return { set: (r, d, o) => q.push([r.path, d, o]), commit: () => { q.forEach(x => put(x[0], x[1], x[2])); return Promise.resolve(); } }; };
  w.db = { doc, collection: col, batch };
  const U = [
    { id: 'u1', name: '見本 両方', union: '見本A', role: 'admin', status: 'active' },
    { id: 'u2', name: '見本 会員', union: '見本A', role: 'member', status: 'active' },
    { id: 'u3', name: '見本 片方', union: '見本B', role: 'admin', status: 'active' },
    { id: 'u4', name: '見本 待ち', union: '見本A', role: 'member', status: 'pending' }
  ];
  w._adminUsersFetch = () => Promise.resolve(U); w._admCkLoad = () => {}; w._shAdmLoad = () => {};
  w._accLoad = () => { w._accA = { mode: 'open', unions: [] }; };
  w.fsGetCol = n => Promise.resolve(inCol(n).map(k => Object.assign({ id: k.split('/').pop() }, D[k])));
  let tm = '', cf = '';
  w.toast = m => { tm = m; }; w.confirm = m => { cf = m; return true; };
  await w._unionCfgLoad(); w.openAdminPanel(); await sleep(40); w.admTab('set'); w.admPg('un'); await sleep(10);
  const row = un => $$('#unStL .un-st').find(r => r.getAttribute('data-un') === un).textContent;
  const v = (id, t) => { $('#' + id).value = t; }, err = () => $('#unErr').textContent, dlg = () => $('#accOv').textContent;
  c('準備の状態：受付 ✓ 頭文字・管理者 ✓', /受付 ✓ MA/.test(row('見本A')) && /管理者 ✓ 見本 両方/.test(row('見本A')), row('見本A'));
  c('準備の状態：受付がまだ・管理者は片方だけ・UPBDが空', /受付がまだ/.test(row('見本B')) && /片方だけ：見本 片方/.test(row('見本B')) && /UPBDが空/.test(row('見本B')), row('見本B'));

  // 1つ足す
  const one = async (n, u, a, p) => { w.unNewOpen(); v('unN', n); v('unU', u); v('unA', a); v('unP', p); sets = []; w.unNewSave(); await sleep(20); };
  await one('見本ａ', '', '', '');
  c('同じ名前（全角・小文字ちがいも）は止める', !sets.length && /もうあります/.test(err()), err());
  await one('見本C', '', '', 'ma');
  c('ほかのユニオンの頭文字は止める', !sets.length && /見本A」が使っています/.test(err()), err());
  await one('見本/C', '', '', 'MC');
  c('/ の入った名前は止める', !sets.length && /使えない文字/.test(err()));
  await one('LOAD', '', '', 'LD');
  c('前のユニオン名は使えない（足すと勝手に新しい名前へ直されるため）', !sets.length && /前の名前/.test(err()));
  await one('見本C', '', '福岡', '');
  c('地域だけで頭文字が無い時は止める', !sets.length && /頭文字も/.test(err()));
  D['appConfig/unions'].list.push({ name: '見本X', upbd: '' }); // ほかのオーナーが同時に足した
  await one('見本C', '見本 三郎', '福岡', 'ｍｃ');
  const L = D['appConfig/unions'], K = D['checkinUnions/見本C'];
  c('足す：NAVIGATOR の一覧と names・ほかの人が足した物も消さない', L.list.map(x => x.name).join() === '見本A,見本B,見本X,見本C' && L.names.join() === '見本A,見本B,見本X,見本C' && L.list[3].upbd === '見本 三郎');
  c('足す：受付にも（地域・頭文字は大文字に）', K && K.name === '見本C' && K.area === '福岡' && K.noPrefix === 'MC' && K.ckMig33 === true && K.unionAdmins.length === 0);
  c('足したらすぐ：登録の選択肢・準備の状態', [].some.call($('#signupUnion').options, o => o.value === '見本C') && /受付 ✓ MC/.test(row('見本C')) && /管理者がまだ/.test(row('見本C')) && !$('#accOv'));
  await one('見本D', '', '', '');
  c('頭文字なしは NAVIGATOR だけ', D['appConfig/unions'].names.indexOf('見本D') >= 0 && !D['checkinUnions/見本D'] && /受付がまだ/.test(row('見本D')));

  // まとめて追加
  w.unBulkOpen(); v('unBkT', '見本E、見本 五郎、大阪、ME\n見本F\t見本 六郎\t東京\tME\n\n見本A,,,'); sets = []; w.unBulkCheck(); await sleep(10);
  c('まとめて：行ごとにまちがいを出し、足すボタンは出さない（貼った中の重なりも）', !sets.length && /直す所 2/.test(dlg()) && /「ME」は「見本E」が使っています/.test(dlg()) && !/つ足す/.test(dlg()));
  w.unBulkOpen(1);
  c('書き直す：書いた物が残っている', /見本E/.test($('#unBkT').value));
  v('unBkT', '見本E、見本 五郎、大阪、ME\n見本F\t見本 六郎\t東京\tMF\n見本G'); w.unBulkCheck(); await sleep(5); w.unBulkSave(); await sleep(20);
  c('まとめて足す：両方に入る（頭文字の無い行は NAVIGATOR だけ）', D['appConfig/unions'].names.slice(-3).join() === '見本E,見本F,見本G' && D['checkinUnions/見本E'].area === '大阪' && D['checkinUnions/見本F'].noPrefix === 'MF' && !D['checkinUnions/見本G']);

  // 受付がまだのユニオンに受付を足す
  w.unCkOpen(1); v('unP', 'MA'); w.unCkSave('見本B'); await sleep(20);
  c('受付を足す：頭文字の重なりは止める', !D['checkinUnions/見本B'] && /使っています/.test(err()));
  v('unP', 'mb'); w.unCkSave('見本B'); await sleep(20);
  c('受付を足す：NAVIGATOR の管理者は受付の管理者にもなる', D['checkinUnions/見本B'].noPrefix === 'MB' && D['checkinUnions/見本B'].unionAdmins.join() === 'u3' && /管理者 ✓ 見本 片方/.test(row('見本B')));

  // 管理者
  w.unMgrOpen(0);
  const bx = id => $$('#unMgL input').find(b => b.value === id);
  c('管理者を選ぶ：所属の人だけ・承認待ちは選べない', $$('#unMgL input').length === 3 && bx('u1').checked && !bx('u2').checked && bx('u4').disabled);
  bx('u2').checked = true; bx('u1').checked = false; w.unMgrSave('見本A'); await sleep(20);
  c('管理者：NAVIGATOR と受付の両方が変わる', D['users/u2'].role === 'admin' && D['users/u1'].role === 'member' && D['checkinUnions/見本A'].unionAdmins.join() === 'u2');
  c('管理者：変わる人を確かめてから', /見本 会員 さん：管理者にする/.test(cf) && /見本 両方 さん：管理者を外す/.test(cf));
  c('管理者：画面にもすぐ出る', /管理者 ✓ 見本 会員/.test(row('見本A')));

  // 通信できない・オーナー以外
  fail = true; await one('見本Z', '', '', 'MZ');
  c('一覧を読めない時は保存しない（今の一覧を消さない）', !sets.length && /保存できませんでした/.test(tm));
  fail = false; w._accDlgClose();
  w.currentUser.uid = 'uAdm'; w.currentUser.role = 'admin'; sets = [];
  w.unNewOpen(); w.unMgrOpen(0);
  c('オーナー以外は開けない', !$('#accOv'));
  w._unAddRows([{ name: 'x', upbd: '', area: '', pre: '' }], () => {}); await sleep(10);
  c('オーナー以外は保存もしない', !sets.length);
  w.currentUser.uid = T.OWNER; w.closeAdminPanel();
});

// v938：結合（共有）で自分のMAPに見えている人（🔗）の OL チェックアウトも読む・🎓の印を出す（架空のデータだけ）
const T = require('../lib/head.js')();
const { w, c, sleep, setWH } = T;
T.run(async () => {
  T.login();
  setWH(390, 844);
  w.currentUser.union = '見本ユニオン';
  w.state.members = [{ id: 'me', lastName: '見本', firstName: '自分', parentId: '', mapType: 'both', title: 'BM', checkinNo: 'MH0001' }];
  w.state.mergedMaps = [{ uid: 'tanaka000', name: '架空 真実', graftId: 'me' }];
  w.state.mergedData = { tanaka000: [
    { id: 't0', lastName: '架空', firstName: '真実', parentId: '', mapType: 'current', title: 'G', checkinNo: 'MH0002' },
    { id: 't1', lastName: '架空', firstName: '早希', parentId: 't0', mapType: 'current', title: 'B2', checkinNo: 'MH0003' },
    { id: 't2', lastName: '架空', firstName: '外した', parentId: 't0', mapType: 'current', title: 'OUT', checkinNo: 'MH0004' },
    { id: 't3', lastName: '架空', firstName: '番号なし', parentId: 't0', mapType: 'current', title: 'B1' }] };
  const subs = [];
  const col0 = w.db.collection;
  const mkQ = (path, f) => ({
    where(a, op, v) { return mkQ(path, f.concat([[a, op, v]])); },
    onSnapshot(cb) { subs.push({ f, cb }); return () => {}; },
    get() { return Promise.resolve({ forEach() {}, docs: [] }); },
  });
  w.db.collection = (p) => (p === 'olCheckouts' ? mkQ(p, []) : col0.call(w.db, p));
  w._olCo.uid = ''; w._olCoStart();
  const s = subs.find((x) => x.f.some((y) => y[0] === 'no'));
  const nos = s ? s.f.filter((y) => y[0] === 'no')[0][2] : [];
  c('自分の人と、結合で見えている人の番号を両方読む', JSON.stringify(nos) === '["MH0001","MH0002","MH0003"]', JSON.stringify(nos));
  c('結合の人でも OUT の人・番号の無い人は読まない', nos.indexOf('MH0004') < 0);
  // 結合の人（架空 真実）にチェックアウトが届いた
  s.cb({ forEach(f) { f({ id: 'k_MH0002_20261203', data: () => ({ no: 'MH0002', name: '架空 真実', impression: '見本の感想', notice: '見本の気づき', ymd: '20261203', atMs: Date.now() }) }); } });
  await sleep(400);
  const fg = w.composeMergedInto(w._ckOwnMembers(), 'current').filter((m) => m._foreign && m.checkinNo === 'MH0002')[0];
  c('結合の人の行に 🎓 の新着が出る', fg && /🎓1/.test(w._olCoBadge(fg, 'bd2')), fg && w._olCoBadge(fg, 'bd2'));
  c('持ち主のMAPの同じ人（元のデータ）の「活動」にも出る', w._olCoFor(w.state.mergedData.tanaka000[0]).length === 1);
  // 結合のデータが後から増えた時だけ読み直す
  subs.length = 0; w._olCoStart();
  c('番号が同じなら読み直さない（読み取りを増やさない）', subs.length === 0);
  w.state.mergedData.tanaka000.push({ id: 't4', lastName: '架空', firstName: '新人', parentId: 't0', mapType: 'current', checkinNo: 'MH0005' });
  w._olCoStart();
  c('結合の人が増えたら読み直す', subs.length > 0 && JSON.stringify(subs[0].f.filter((y) => y[0] === 'no')[0][2]).indexOf('MH0005') >= 0);
  w.state.mergedMaps[0].hidden = true; subs.length = 0; w._olCoStart();
  const nos2 = subs.length ? subs[0].f.filter((y) => y[0] === 'no')[0][2] : [];
  c('結合を非表示にしたら、その人たちは読まない', JSON.stringify(nos2) === '["MH0001"]', JSON.stringify(nos2));
});

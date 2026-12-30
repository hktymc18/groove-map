// 受付 v213：DLR のリザーブ席 checkinEvents/{eid}/seats/{会員番号}。
//   研修生登録の担当（どのユニオンでも）が、「リザーブ席を受け付ける」イベントにだけ、決まった形で書ける／主催は読める・消せる（架空データ）
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, getDocs, collection, deleteDoc } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'seat-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.FS_PORT || 8089) } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'checkinUnions/GRANT'), { trainers: ['tr1'] });
    await setDoc(doc(d, 'checkinUnions/ANTARES'), { unionAdmins: ['aadm'], trainers: ['tr2'] });
    for (const [u, un] of [['tr1', 'GRANT'], ['tr2', 'ANTARES'], ['mem', 'GRANT'], ['aadm', 'ANTARES'], ['amem', 'ANTARES']]) await setDoc(doc(d, 'users/' + u), { union: un, status: 'active' });
    await setDoc(doc(d, 'checkinEvents/eA'), { hostUnion: 'ANTARES', unions: ['ANTARES'], seatOn: true, date: '2027-01-02' });
    await setDoc(doc(d, 'checkinEvents/eX'), { hostUnion: 'ANTARES', unions: ['ANTARES'], date: '2027-01-02' });
  });
  const as = u => env.authenticatedContext(u).firestore();
  const S = (db, ev, no, x) => setDoc(doc(db, 'checkinEvents/' + ev + '/seats/' + no), Object.assign({ no, name: '見本 研修', union: 'GRANT', n: 3, ref: '見本 紹介', b: '見本 B', by: x && x.by || '', byName: '見本 担当', atMs: 1 }, x || {}));
  c('ほかのユニオン（GRANT）の担当が、アンタレスの DLR に席を取れる', await ok(S(as('tr1'), 'eA', 'GR0009', { by: 'tr1' })));
  c('アンタレスの担当も取れる（2席・B なし）', await ok(S(as('tr2'), 'eA', 'AN0001', { by: 'tr2', union: 'ANTARES', n: 2, b: '' })));
  c('担当でない人は取れない', !(await ok(S(as('mem'), 'eA', 'GR0010', { by: 'mem' }))));
  c('「リザーブ席を受け付ける」でないイベントには取れない', !(await ok(S(as('tr1'), 'eX', 'GR0009', { by: 'tr1' }))));
  c('席数は 2 か 3 だけ', !(await ok(S(as('tr1'), 'eA', 'GR0011', { by: 'tr1', n: 5 }))));
  c('ID（会員番号）と中身が違うと取れない', !(await ok(S(as('tr1'), 'eA', 'GR0012', { by: 'tr1', no: 'GR9999' }))));
  c('他人の名前（by）では取れない', !(await ok(S(as('tr1'), 'eA', 'GR0013', { by: 'tr2' }))));
  c('ほかの項目は書けない', !(await ok(S(as('tr1'), 'eA', 'GR0014', { by: 'tr1', phone: '000' }))));
  c('ログインしていない人は取れない', !(await ok(S(env.unauthenticatedContext().firestore(), 'eA', 'GR0015', { by: 'x' }))));
  c('主催の管理者は一覧を読める', await ok(getDocs(collection(as('aadm'), 'checkinEvents/eA/seats'))));
  c('主催のメンバーも一覧を読める（当日の受付）', await ok(getDocs(collection(as('amem'), 'checkinEvents/eA/seats'))));
  c('担当（ほかのユニオン）も読める（いまの席数）', await ok(getDocs(collection(as('tr1'), 'checkinEvents/eA/seats'))));
  c('関係ない一般の人は読めない', !(await ok(getDoc(doc(as('mem'), 'checkinEvents/eA/seats/GR0009')))));
  c('担当は席を空けられる（取り消し・日程の変更）', await ok(deleteDoc(doc(as('tr1'), 'checkinEvents/eA/seats/GR0009'))));
  c('主催の管理者も空けられる', await ok(deleteDoc(doc(as('aadm'), 'checkinEvents/eA/seats/AN0001'))));
  c('担当でない人は空けられない', !(await ok(deleteDoc(doc(as('mem'), 'checkinEvents/eA/seats/AN0001')))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();

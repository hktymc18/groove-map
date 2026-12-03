// 受付 v191：稼働のお知らせ。kadouNotify はユニオン管理者・オーナーだけ／kadouQueue はログインした人が決まった形でだけ置ける／
//   kadouSent・kadouQueue はクライアントから読めない（架空データ）
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, updateDoc, deleteDoc } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'kadou-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.FS_PORT || 8089) } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'checkinUnions/U1'), { unionAdmins: ['adm'], admins: ['rcp'], leaders: ['ld'], issuer: 'U1' });
    for (const [u, un, st] of [['adm', 'U1'], ['rcp', 'U1'], ['ld', 'U1'], ['mem', 'U1'], ['off', 'U1', 'disabled']]) await setDoc(doc(d, 'users/' + u), { union: un, status: st || 'active' });
    await setDoc(doc(d, 'kadouSent/U1_20261203'), { at: 1 });
  });
  const as = u => env.authenticatedContext(u).firestore();
  const K = { kadouNotify: { ld: ['見本 上田'] } };
  c('ユニオン管理者は送り先（kadouNotify）を変えられる', await ok(updateDoc(doc(as('adm'), 'checkinUnions/U1'), K)));
  c('受付管理者は送り先を変えられない', !(await ok(updateDoc(doc(as('rcp'), 'checkinUnions/U1'), { kadouNotify: { rcp: ['x'] } }))));
  c('受付管理者は今まで通り、ほかの設定（発行者名）は変えられる', await ok(updateDoc(doc(as('rcp'), 'checkinUnions/U1'), { issuer: 'U1 受付' })));
  c('リーダーは送り先を変えられない', !(await ok(updateDoc(doc(as('ld'), 'checkinUnions/U1'), { kadouNotify: { ld: ['x'] } }))));
  const Q = (db, id, x) => setDoc(doc(db, 'kadouQueue/' + id), Object.assign({ un: 'U1', date: '2026-12-03', at: 1764730000000 }, x || {}));
  c('ログインした人は順番待ち（kadouQueue）を置ける', await ok(Q(as('mem'), 'U1_20261203')));
  c('置き直せる（同じ日の2回目の受付終了）', await ok(Q(as('rcp'), 'U1_20261203', { at: 1764730100000 })));
  c('ほかの項目は書けない', !(await ok(Q(as('mem'), 'U1_20261203', { note: 'x' }))));
  c('名前（ID）と中身が合わないと置けない', !(await ok(Q(as('mem'), 'U9_20261203'))));
  c('日付の形が違うと置けない', !(await ok(Q(as('mem'), 'U1_2026123', { date: '2026-12-3' }))));
  c('ログインしていない人は置けない', !(await ok(Q(env.unauthenticatedContext().firestore(), 'U1_20261203'))));
  c('止められたアカウントは置けない', !(await ok(Q(as('off'), 'U1_20261203'))));
  c('順番待ちは読めない', !(await ok(getDoc(doc(as('adm'), 'kadouQueue/U1_20261203')))));
  c('順番待ちは消せない（サーバーが消す）', !(await ok(deleteDoc(doc(as('adm'), 'kadouQueue/U1_20261203')))));
  c('送った印（kadouSent）は読めない', !(await ok(getDoc(doc(as('adm'), 'kadouSent/U1_20261203')))));
  c('送った印は書けない', !(await ok(setDoc(doc(as('adm'), 'kadouSent/U1_20261204'), { at: 1 }))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();

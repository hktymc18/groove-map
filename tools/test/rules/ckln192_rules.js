// 受付 v192（連携の画面で、名前だけ同じ人をまとめて紐付ける）の書き方が firestore.rules で通るかを、エミュレータで試す（架空のデータだけ）
//   書き方：users/{uid} に { ckNo, ckSetBy: 自分, ckSetAt } だけ（ルール ckLinkByCk）
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, updateDoc } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'ckln-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'checkinUnions/REVE'), { name: 'REVE', unionAdmins: ['ua'], admins: ['ck'] });
    await setDoc(doc(d, 'users/ua'), { name: '見本 統括', union: 'REVE', status: 'active' });
    await setDoc(doc(d, 'users/ck'), { name: '見本 受付', union: 'REVE', status: 'active' });
    await setDoc(doc(d, 'users/mem'), { name: '見本 一般', union: 'REVE', status: 'active' });
    await setDoc(doc(d, 'users/a'), { name: '架空 一子', union: 'REVE', status: 'active' });
    await setDoc(doc(d, 'users/b'), { name: '架空 二子', union: 'REVE', status: 'active' });
    await setDoc(doc(d, 'users/done'), { name: '架空 済み', union: 'REVE', status: 'active', ckNo: 'R009' });
    await setDoc(doc(d, 'users/x'), { name: '架空 よそ', union: 'OTHER', status: 'active' });
    for (const [no, un] of [['R001', 'REVE'], ['R002', 'REVE'], ['R003', 'REVE'], ['R009', 'REVE'], ['O001', 'OTHER']]) await setDoc(doc(d, 'checkinMembers/' + no), { no, union: un, name: '架空', active: true });
  });
  const F = (u) => env.authenticatedContext(u).firestore();
  const W = (me, uid, no, extra) => updateDoc(doc(F(me), 'users/' + uid), Object.assign({ ckNo: no, ckSetBy: me, ckSetAt: new Date().toISOString() }, extra || {}));
  c('ユニオン管理者（受付）は、まだ紐付いていない人を紐付けられる', await ok(W('ua', 'a', 'R001')));
  c('受付管理者も紐付けられる', await ok(W('ck', 'b', 'R002')));
  c('一般のメンバーは紐付けられない', !(await ok(W('mem', 'x', 'O001'))) && !(await ok(updateDoc(doc(F('mem'), 'users/done'), { ckNo: 'R003', ckSetBy: 'mem', ckSetAt: 'x' }))));
  c('もう紐付いている人は、受付からは付け替えられない', !(await ok(W('ck', 'done', 'R003'))));
  c('よそのユニオンの名簿の番号とは紐付けられない', !(await ok(W('ck', 'x', 'O001'))));
  c('ckNo などのほかは変えられない（名前を一緒に変えるのはだめ）', !(await ok(W('ck', 'mem', 'R003', { name: '変えた' }))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();

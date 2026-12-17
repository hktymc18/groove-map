// 受付 v201（ユニオン管理者・リーダーが自分のユニオンの Beauty の設定を変える）の firestore.rules を、Firestore エミュレータで試す（架空のデータだけ）
//   eu＝変えたユニオン。un.{eu} だけを変えられる。ほかのユニオン・全体の設定（testers・cardNos など）は変えられない
//   準備・実行は ckpf109_rules.js と同じ
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, updateDoc, serverTimestamp } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'bun201-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  const OWN = 'j2DPDAccCygHmR9i5K3bTvHnH0V2';
  const U0 = { GRANT: { on: true, inv: 'test', cs: 'test', instant: true }, REVE: { on: true, inv: 'all', cs: 'all', instant: true } };
  const reset = () => env.withSecurityRulesDisabled(async (cx) => { await setDoc(doc(cx.firestore(), 'checkinConfig/beauty'), { testers: ['x'], cardNos: ['RV0001'], un: U0 }); });
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'checkinUnions/GRANT'), { name: 'GRANT', unionAdmins: ['adm1'], leaders: ['ld1'] });
    await setDoc(doc(d, 'checkinUnions/REVE'), { name: 'REVE' });
    for (const u of ['adm1', 'ld1', 'mem1', OWN]) await setDoc(doc(d, 'users/' + u), { name: u, union: 'GRANT', status: 'active' });
  });
  await reset();
  const db = (u) => env.authenticatedContext(u).firestore();
  const G = (g) => ({ ...U0, GRANT: g });
  const w = (u, data) => updateDoc(doc(db(u), 'checkinConfig/beauty'), { by: u, at: serverTimestamp(), ...data });
  const g1 = { on: true, inv: 'test', cs: 'test', instant: false, nos: ['GR0012'], csNos: ['U1'] };
  c('リーダー：自分のユニオン（GRANT）を変えられる', await ok(w('ld1', { un: G(g1), eu: 'GRANT' }))); await reset();
  c('ユニオン管理者：自分のユニオンを変えられる', await ok(w('adm1', { un: G({ ...g1, inv: 'all', cs: 'all' }), eu: 'GRANT' }))); await reset();
  c('一般メンバーは変えられない', !(await ok(w('mem1', { un: G(g1), eu: 'GRANT' })))); await reset();
  c('リーダー：ほかのユニオン（REVE）は変えられない', !(await ok(w('ld1', { un: { ...U0, REVE: { on: false } }, eu: 'REVE' })))); await reset();
  c('リーダー：eu を GRANT にして REVE も変えるのはだめ', !(await ok(w('ld1', { un: { GRANT: g1, REVE: { on: false } }, eu: 'GRANT' })))); await reset();
  c('リーダー：全体の設定（cardNos）は変えられない', !(await ok(w('ld1', { un: G(g1), eu: 'GRANT', cardNos: ['GR0099'] })))); await reset();
  c('リーダー：確認メンバー（testers）は変えられない', !(await ok(w('ld1', { un: G(g1), eu: 'GRANT', testers: ['ld1'] })))); await reset();
  c('知らない項目はだめ', !(await ok(w('ld1', { un: G({ ...g1, x: 1 }), eu: 'GRANT' })))); await reset();
  c('inv は all・test だけ', !(await ok(w('ld1', { un: G({ ...g1, inv: 'yes' }), eu: 'GRANT' })))); await reset();
  c('nos は300まで', !(await ok(w('ld1', { un: G({ ...g1, nos: Array.from({ length: 301 }, (_, i) => 'N' + i) }), eu: 'GRANT' })))); await reset();
  c('by は自分', !(await ok(updateDoc(doc(db('ld1'), 'checkinConfig/beauty'), { un: G(g1), eu: 'GRANT', by: 'adm1', at: serverTimestamp() })))); await reset();
  c('オーナー：eu を付けても今までどおり保存できる', await ok(setDoc(doc(db(OWN), 'checkinConfig/beauty'), { un: G(g1), eu: 'GRANT', testers: [], by: OWN, at: serverTimestamp() }, { merge: true })));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

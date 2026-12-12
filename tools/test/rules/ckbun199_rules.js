// 受付 v199（ユニオンごとの Beauty）の firestore.rules を、Firestore エミュレータで試す（架空のデータだけ）
//   checkinConfig/beauty.un（ユニオンごとの設定）はオーナーだけが書ける・地図（map）だけ・だれでも読める（会員証が読む）
//   準備・実行は ckpf109_rules.js と同じ
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, serverTimestamp } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'bun199-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  const OWN = 'j2DPDAccCygHmR9i5K3bTvHnH0V2';
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'checkinUnions/REVE'), { name: 'REVE', unionAdmins: ['adm1'] });
    await setDoc(doc(d, 'users/adm1'), { name: 'adm1', union: 'REVE', status: 'active' });
    await setDoc(doc(d, 'users/' + OWN), { name: 'owner', union: 'REVE', status: 'active' });
  });
  const OW = env.authenticatedContext(OWN).firestore(), AD = env.authenticatedContext('adm1').firestore(), NO = env.unauthenticatedContext().firestore();
  const U = { REVE: { on: true, inv: 'all', cs: 'test', instant: true }, ANTARES: { on: false, inv: 'test', cs: 'test', instant: false } };
  c('オーナーはユニオンごとの設定を保存できる', await ok(setDoc(doc(OW, 'checkinConfig/beauty'), { un: U, csOpen: false, by: OWN, at: serverTimestamp() }, { merge: true })));
  c('地図（map）でないものはだめ', !(await ok(setDoc(doc(OW, 'checkinConfig/beauty'), { un: 'REVE' }, { merge: true }))));
  c('ユニオン管理者は変えられない（オーナーだけ）', !(await ok(setDoc(doc(AD, 'checkinConfig/beauty'), { un: { REVE: { on: false } } }, { merge: true }))));
  c('会員証（ログインなし）からも読める', await ok(getDoc(doc(NO, 'checkinConfig/beauty'))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

// NAVIGATOR v956：「Beauty を使う」がオンのユニオンの人は、自分のユニオンのユーザーの名簿（checkinUsers）を読める（読むだけ）。
//   オフのユニオン・ほかのユニオン・書き換えはだめ。準備・実行は ckpf109_rules.js と同じ（架空のデータだけ）
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, getDocs, updateDoc, collection, query, where } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'um956-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'checkinConfig/beauty'), { testers: [], un: { GRANT: { on: true }, REVE: { on: false } } });
    await setDoc(doc(d, 'checkinUnions/GRANT'), { name: 'GRANT' });
    await setDoc(doc(d, 'checkinUnions/REVE'), { name: 'REVE' });
    await setDoc(doc(d, 'users/g1'), { name: 'g1', union: 'GRANT', status: 'active', ckNo: 'GR0001' });
    await setDoc(doc(d, 'users/r1'), { name: 'r1', union: 'REVE', status: 'active', ckNo: 'RV0001' });
    await setDoc(doc(d, 'users/r2'), { name: 'r2', union: 'REVE', status: 'active', ckNo: 'RV0001' });
    await setDoc(doc(d, 'appConfig/features'), { flags: { bxall: { on: false, testers: ['r2'] } } });
    await setDoc(doc(d, 'checkinUsers/uG'), { uid: 'uG', name: '見本 はなこ', union: 'GRANT', referrerNo: 'GR0001', active: true });
    await setDoc(doc(d, 'checkinUsers/uR'), { uid: 'uR', name: '見本 さくら', union: 'REVE', referrerNo: 'RV0001', active: true });
  });
  const db = (u) => env.authenticatedContext(u).firestore();
  c('オンのユニオン（GRANT）の人：自分が紹介したユーザーを一覧で読める', await ok(getDocs(query(collection(db('g1'), 'checkinUsers'), where('union', '==', 'GRANT'), where('referrerNo', '==', 'GR0001')))));
  c('オンのユニオンの人：1人分も読める', await ok(getDoc(doc(db('g1'), 'checkinUsers/uG'))));
  c('オンのユニオンの人：ほかのユニオンは読めない', !(await ok(getDocs(query(collection(db('g1'), 'checkinUsers'), where('union', '==', 'REVE'), where('referrerNo', '==', 'RV0001'))))));
  c('オンのユニオンの人：書き換えはできない', !(await ok(updateDoc(doc(db('g1'), 'checkinUsers/uG'), { name: 'x' }))));
  c('オフのユニオン（REVE）の人は読めない（今までどおり）', !(await ok(getDocs(query(collection(db('r1'), 'checkinUsers'), where('union', '==', 'REVE'), where('referrerNo', '==', 'RV0001'))))));
  c('v957：機能のテストで「ユーザー台帳」を先に見られる人は、オフのユニオンでも自分のユニオンを読める', await ok(getDocs(query(collection(db('r2'), 'checkinUsers'), where('union', '==', 'REVE'), where('referrerNo', '==', 'RV0001')))));
  c('v957：その人もほかのユニオンは読めない', !(await ok(getDocs(query(collection(db('r2'), 'checkinUsers'), where('union', '==', 'GRANT'), where('referrerNo', '==', 'GR0001'))))));
  c('v957：その人も書き換えはできない', !(await ok(updateDoc(doc(db('r2'), 'checkinUsers/uR'), { name: 'x' }))));
  await env.withSecurityRulesDisabled(async (cx) => { await setDoc(doc(cx.firestore(), 'appConfig/features'), { flags: { bxall: { on: true, testers: [] } } }); });
  c('v957：「ユーザー台帳」を全員に公開した時は、オフのユニオンの人も自分のユニオンを読める', await ok(getDocs(query(collection(db('r1'), 'checkinUsers'), where('union', '==', 'REVE'), where('referrerNo', '==', 'RV0001')))));
  c('ログインしていない人は読めない', !(await ok(getDocs(query(collection(env.unauthenticatedContext().firestore(), 'checkinUsers'), where('union', '==', 'GRANT'), where('referrerNo', '==', 'GR0001'))))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

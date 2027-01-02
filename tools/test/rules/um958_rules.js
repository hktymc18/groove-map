// NAVIGATOR v958：本番の大きさのデータ（確認メンバー60人・ユニオンの担当の一覧など）でも、ユーザー台帳の取り込み（checkinUsers の一覧）が
//   ルールの式の数の上限（1000）にかからずに読めるかを試す（架空のデータだけ）。前のルールでは確認メンバーでも上限で読めなかった
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDocs, collection, query, where } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error|maximum of 1000/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'um958-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  const arr = (p, n) => Array.from({ length: n }, (_, i) => p + i);
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    const un = {}; ['GRANT', 'REVE', 'FELIN', 'SFIDA', 'LIEN', 'X1', 'X2'].forEach(k => un[k] = { on: k === 'GRANT' || k === 'REVE', inv: 'test', cs: 'test', instant: true, nos: arr('N', 40), csNos: arr('C', 20) });
    await setDoc(doc(d, 'checkinConfig/beauty'), { testers: arr('t', 60).concat(['tst']), cardNos: arr('RV', 80), un });
    await setDoc(doc(d, 'appConfig/features'), { flags: { bxall: { on: false, testers: [] }, sheet2: { on: false, testers: arr('a', 5) } } });
    await setDoc(doc(d, 'checkinUnions/GRANT'), { name: 'GRANT', unionAdmins: arr('ua', 5), admins: arr('ad', 10), leaders: arr('ld', 10), trainers: arr('tr', 20), coreAdmins: arr('ca', 3), dayStaff: arr('ds', 20) });
    await setDoc(doc(d, 'checkinUnions/X1'), { name: 'X1', unionAdmins: arr('ua', 5), admins: arr('ad', 10).concat(['xad']), leaders: arr('ld', 10), trainers: arr('tr', 20), coreAdmins: arr('ca', 3), dayStaff: arr('ds', 20).concat(['xds']) });
    for (const u of ['xds', 'xad']) await setDoc(doc(d, 'users/' + u), { name: u, union: 'X1', status: 'active' });
    await setDoc(doc(d, 'checkinUsers/x1'), { uid: 'x1', name: 'n', union: 'X1', active: true });
    for (const u of ['ds0', 'ad0']) await setDoc(doc(d, 'users/' + u), { name: u, union: 'GRANT', status: 'active' });
    await setDoc(doc(d, 'users/r9'), { name: 'r9', union: 'REVE', status: 'active' });
    for (const u of ['hay', 'tst']) await setDoc(doc(d, 'users/' + u), { name: u, union: 'GRANT', area: '東京', status: 'active', ckNo: 'GRANT017', role: '' });
    await setDoc(doc(d, 'checkinMembers/GRANT017'), { union: 'GRANT', active: true });
    for (let i = 0; i < 5; i++) await setDoc(doc(d, 'checkinUsers/u' + i), { uid: 'u' + i, name: 'n', union: 'GRANT', referrerNo: 'GRANT017', active: true, createdAt: new Date() });
  });
  const db = (u) => env.authenticatedContext(u).firestore();
  c('「Beauty を使う」がオンのユニオンの人（確認メンバーでない）は、自分が紹介した人を読める', (await ok(getDocs(query(collection(db('hay'), 'checkinUsers'), where('union', '==', 'GRANT'), where('referrerNo', '==', 'GRANT017'))))));
  c('確認メンバーは、自分が紹介した人を読める', (await ok(getDocs(query(collection(db('tst'), 'checkinUsers'), where('union', '==', 'GRANT'), where('referrerNo', '==', 'GRANT017'))))));
  c('そのユニオンの DAY HOST は読める', (await ok(getDocs(query(collection(db('ds0'), 'checkinUsers'), where('union', '==', 'GRANT'))))));
  c('そのユニオンの受付管理者は読める', (await ok(getDocs(query(collection(db('ad0'), 'checkinUsers'), where('union', '==', 'GRANT'))))));
  c('ほかのユニオンの人は読めない', !(await ok(getDocs(query(collection(db('r9'), 'checkinUsers'), where('union', '==', 'GRANT'))))));
  c('オフのユニオンの DAY HOST は今までどおり読める', (await ok(getDocs(query(collection(db('xds'), 'checkinUsers'), where('union', '==', 'X1'))))));
  c('オフのユニオンの受付管理者は今までどおり読める', (await ok(getDocs(query(collection(db('xad'), 'checkinUsers'), where('union', '==', 'X1'))))));
  c('新しく登録した人だけの読み込み（union＋createdAt）も読める', (await ok(getDocs(query(collection(db('ds0'), 'checkinUsers'), where('union', '==', 'GRANT'), where('createdAt', '>', new Date(0)))))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();

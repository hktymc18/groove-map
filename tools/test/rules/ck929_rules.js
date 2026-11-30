// v929（受付で登録された研修生を自動でMAPに入れる）の読み方が firestore.rules で通るかを、エミュレータで試す（架空のデータだけ）
//   読み方：checkinMembers を union == 自分のユニオン ＋ createdAt >= いつから で読む
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, collection, query, where, getDocs, Timestamp } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'cknt-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  const now = Date.now();
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'users/me'), { name: '見本 自分', union: 'REVE', status: 'active' });
    await setDoc(doc(d, 'users/other'), { name: '見本 よそ', union: 'OTHER', status: 'active' });
    await setDoc(doc(d, 'users/off'), { name: '見本 止めた', union: 'REVE', status: 'disabled' });
    await setDoc(doc(d, 'checkinMembers/R001'), { no: 'R001', union: 'REVE', name: '架空 一郎', referrer: '見本 自分', trainee: true, active: true, createdAt: Timestamp.fromMillis(now - 3600000) });
    await setDoc(doc(d, 'checkinMembers/R002'), { no: 'R002', union: 'REVE', name: '架空 古い', trainee: true, active: true, createdAt: Timestamp.fromMillis(now - 40 * 86400000) });
    await setDoc(doc(d, 'checkinMembers/O001'), { no: 'O001', union: 'OTHER', name: '架空 よそ', trainee: true, active: true, createdAt: Timestamp.fromMillis(now - 3600000) });
  });
  const F = (u) => env.authenticatedContext(u).firestore();
  const q = (db, un) => getDocs(query(collection(db, 'checkinMembers'), where('union', '==', un), where('createdAt', '>=', Timestamp.fromMillis(now - 14 * 86400000))));
  const ME = F('me');
  c('自分のユニオンの「最近登録された人」は読める', await ok(q(ME, 'REVE')));
  const r = await q(ME, 'REVE').catch(() => null);
  c('読めるのは最近の人だけ（40日前の人は入らない）', r && r.size === 1 && r.docs[0].id === 'R001');
  c('よそのユニオンの名簿は読めない（今まで通り）', !(await ok(q(ME, 'OTHER'))));
  c('止めた（無効の）人は読めない', !(await ok(q(F('off'), 'REVE'))));
  c('ログインしていない人は読めない', !(await ok(q(env.unauthenticatedContext().firestore(), 'REVE'))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();

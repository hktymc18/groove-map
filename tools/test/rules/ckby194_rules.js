// 受付 v194（リーダーも DAY HOST と同じこと）の firestore.rules を、Firestore エミュレータで試す（架空のデータだけ）
//   リーダー：DAY HOST（dayStaff）を決められる・ユニオン管理者などは決められない・相談スタッフを登録できる・ユーザーの名簿を読める
//   ふつうのメンバー：どれもできない
//   準備・実行は ckpf109_rules.js と同じ
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, updateDoc, getDocs, collection, query, where, serverTimestamp } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'by194-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'checkinUnions/REVE'), { name: 'REVE', leaders: ['ld1'], dayStaff: ['host1'], unionAdmins: ['adm1'] });
    await setDoc(doc(d, 'checkinUnions/ANT'), { name: 'ANT', leaders: ['ld2'], dayStaff: [] });
    for (const u of ['ld1', 'host1', 'adm1', 'mem1', 'cs1']) await setDoc(doc(d, 'users/' + u), { name: u, union: 'REVE', status: 'active' });
    await setDoc(doc(d, 'users/ld2'), { name: 'ld2', union: 'ANT', status: 'active' });
    await setDoc(doc(d, 'checkinUsers/u1'), { uid: 'u1', name: '見本 みどり', union: 'REVE', visits: 1 });
  });
  const ctx = (u) => env.authenticatedContext(u).firestore();
  const L1 = ctx('ld1'), L2 = ctx('ld2'), M1 = ctx('mem1');
  c('リーダーは DAY HOST を決められる', await ok(updateDoc(doc(L1, 'checkinUnions/REVE'), { dayStaff: ['host1', 'cs1'] })));
  c('リーダーはユニオン管理者・リーダーは決められない', !(await ok(updateDoc(doc(L1, 'checkinUnions/REVE'), { unionAdmins: ['ld1'] }))) && !(await ok(updateDoc(doc(L1, 'checkinUnions/REVE'), { leaders: ['ld1', 'mem1'] }))));
  c('リーダーは「体感のその後を DAY HOST に見せる」は変えられない（管理者だけ）', !(await ok(updateDoc(doc(L1, 'checkinUnions/REVE'), { hostFollow: true }))));
  c('ほかのユニオンのリーダーは決められない', !(await ok(updateDoc(doc(L2, 'checkinUnions/REVE'), { dayStaff: ['ld2'] }))));
  c('ふつうのメンバーは DAY HOST を決められない', !(await ok(updateDoc(doc(M1, 'checkinUnions/REVE'), { dayStaff: ['mem1'] }))));
  const CS = { name: 'cs1', tags: ['skin'], bio: '', off: false, ord: 1, by: 'ld1', at: serverTimestamp() };
  c('リーダーは相談を受けるスタッフを登録できる', await ok(setDoc(doc(L1, 'ckCs/REVE/s/cs1'), CS)));
  c('ふつうのメンバーは登録できない', !(await ok(setDoc(doc(M1, 'ckCs/REVE/s/mem1'), Object.assign({}, CS, { name: 'mem1', by: 'mem1' })))));
  c('リーダーはユーザーの名簿を読める（DAY HOST と同じ）', await ok(getDocs(query(collection(L1, 'checkinUsers'), where('union', '==', 'REVE')))));
  c('ふつうのメンバー・ほかのユニオンのリーダーは読めない', !(await ok(getDocs(query(collection(M1, 'checkinUsers'), where('union', '==', 'REVE'))))) && !(await ok(getDocs(query(collection(L2, 'checkinUsers'), where('union', '==', 'REVE'))))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

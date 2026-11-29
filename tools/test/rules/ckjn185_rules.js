// 受付 v185（登録したらすぐカード）の firestore.rules を、Firestore エミュレータで試す（架空のデータだけ）
//   会場の QR からは登録できない（紹介者の QR・友だちの招待リンクだけ）／「すぐ使える」はオーナーだけが変えられる／
//   受付の人は、アプリで登録した人の「最初のイベント」を、空の時だけ入れられる
//   準備・実行は ckpf109_rules.js と同じ
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, updateDoc, serverTimestamp, increment } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'jn185-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  const OWN = 'j2DPDAccCygHmR9i5K3bTvHnH0V2';
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'ckJoin/r_aaaaaaaaaaaaaaaaaaaa'), { kind: 'ref', union: 'REVE', refNo: 'P004', refName: '見本 紹介' });
    await setDoc(doc(d, 'ckJoin/v_evA'), { kind: 'venue', union: 'REVE', evId: 'evA' });
    await setDoc(doc(d, 'users/st1'), { name: 'st1', union: 'REVE', status: 'active' });
    await setDoc(doc(d, 'users/' + OWN), { name: 'owner', union: 'REVE', status: 'active' });
    await setDoc(doc(d, 'checkinUsers/u1'), { uid: 'u1', name: '見本 みどり', union: 'REVE', visits: 0, firstEv: '', lastEv: '', lastAt: 1, createdBy: 'self' });
    await setDoc(doc(d, 'checkinUsers/u2'), { uid: 'u2', name: '見本 はなこ', union: 'REVE', visits: 3, firstEv: 'evOld', lastEv: 'evOld', lastAt: 1 });
  });
  const NO = env.unauthenticatedContext().firestore(), ST = env.authenticatedContext('st1').firestore(), OW = env.authenticatedContext(OWN).firestore();
  const ap = (join, x) => Object.assign({ join, name: '見本 みどり', kana: '', union: 'REVE', refNo: '', refName: '', invUid: '', invName: '', evId: '', ok: true, st: 'wait', at: serverTimestamp() }, x);
  c('紹介者の QR からは登録できる', await ok(setDoc(doc(NO, 'ckApply/' + 'a'.repeat(24)), ap('r_aaaaaaaaaaaaaaaaaaaa', { refNo: 'P004', refName: '見本 紹介' }))));
  c('会場の QR からは登録できない', !(await ok(setDoc(doc(NO, 'ckApply/' + 'b'.repeat(24)), ap('v_evA', { evId: 'evA' })))));
  c('最初から done（すぐカード）にはできない（作るのはサーバーだけ）', !(await ok(setDoc(doc(NO, 'ckApply/' + 'c'.repeat(24)), ap('r_aaaaaaaaaaaaaaaaaaaa', { refNo: 'P004', refName: '見本 紹介', st: 'done' })))));
  c('「すぐ使える」はオーナーが変えられる', await ok(setDoc(doc(OW, 'checkinConfig/beauty'), { instant: true, by: OWN, at: serverTimestamp() }, { merge: true })));
  c('「すぐ使える」は true/false だけ', !(await ok(setDoc(doc(OW, 'checkinConfig/beauty'), { instant: 'yes' }, { merge: true }))));
  c('オーナー以外は変えられない', !(await ok(setDoc(doc(ST, 'checkinConfig/beauty'), { instant: false }, { merge: true }))));
  c('受付の人：はじめての来場で、最初のイベントを入れられる', await ok(updateDoc(doc(ST, 'checkinUsers/u1'), { visits: increment(1), lastAt: 2, lastEv: 'evA', firstEv: 'evA' })));
  c('受付の人：最初のイベントが入っている人は変えられない', !(await ok(updateDoc(doc(ST, 'checkinUsers/u2'), { visits: increment(1), lastAt: 2, lastEv: 'evA', firstEv: 'evA' }))));
  c('受付の人：ふつうの来場（最初のイベントは変えない）はいつもどおり', await ok(updateDoc(doc(ST, 'checkinUsers/u2'), { visits: increment(1), lastAt: 3, lastEv: 'evB' })));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

// 受付 v216（相談を消す・端末の付け替え・オーナーが読んだ記録・名簿の範囲）の firestore.rules を、エミュレータで試す（架空のデータだけ）
//   準備・実行は ckpf109_rules.js と同じ
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, collection, query, where, writeBatch, serverTimestamp } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'gone216-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  const TK = 'a'.repeat(32), OWN = 'j2DPDAccCygHmR9i5K3bTvHnH0V2', now = Date.now(), DAY = 86400000;
  const raw = (f) => env.withSecurityRulesDisabled((cx) => f(cx.firestore()));
  const th = (d, id, x) => setDoc(doc(d, 'ckDm/' + id), Object.assign({ tk: TK, un: 'U', sUid: 'st1', st: 'open', at: new Date(now - DAY), upAt: now }, x || {}));
  await raw(async (d) => {
    await setDoc(doc(d, 'checkinUnions/U'), { name: 'U', unionAdmins: ['ua'], admins: ['ad'], leaders: ['ld'], dayStaff: ['host1'] });
    await setDoc(doc(d, 'checkinConfig/beauty'), { un: { U: { on: true } }, testers: ['tst'] });
    for (const [u, no] of [['st1', 'N1'], ['ua', ''], ['ad', ''], ['ld', ''], ['host1', ''], ['m1', 'N5'], ['m2', 'N6'], ['m0', ''], ['tst', 'N7'], [OWN, '']]) await setDoc(doc(d, 'users/' + u), { name: u, union: 'U', status: 'active', ckNo: no });
    await setDoc(doc(d, 'users/ldOff'), { union: 'U', status: 'disabled' });
    await setDoc(doc(d, 'checkinUsers/a'), { uid: 'a', name: '見本', union: 'U', referrerNo: 'N5', cardToken: TK });
    await setDoc(doc(d, 'checkinUsers/b'), { uid: 'b', name: '見本', union: 'U', referrerNo: '', cardToken: 'b'.repeat(32) });
    await setDoc(doc(d, 'cards/' + TK), { kind: 'user', no: 'a', union: 'U' });
    await setDoc(doc(d, 'ckBind/' + TK), { uids: ['dev1'], by: 'self', at: new Date(now - 2 * DAY) });
    await setDoc(doc(d, 'ckCs/U/s/st1'), { name: 's' });
    for (const id of ['t1', 'rep', 'repDone', 'own']) { await th(d, id, id === 'rep' ? { rep: { at: 1 } } : id === 'repDone' ? { rep: { at: 1 }, repDone: { at: 2, by: OWN } } : {}); for (let i = 0; i < 3; i++) await setDoc(doc(d, 'ckDm/' + id + '/m/' + i), { by: 'u', uid: 'dev1', t: 'x', at: new Date() }); }
  });
  const an = (u) => env.authenticatedContext(u, { firebase: { sign_in_provider: 'anonymous' } }).firestore(), as = (u) => env.authenticatedContext(u).firestore();
  const A = an('dev1'), B = an('dev2'), S = as('st1'), OW = as(OWN), H = as('host1');
  const wipe = async (d, id) => { const b = writeBatch(d); for (let i = 0; i < 3; i++) b.delete(doc(d, 'ckDm/' + id + '/m/' + i)); await b.commit(); return deleteDoc(doc(d, 'ckDm/' + id)); };
  // 消す
  c('担当スタッフ・DAY HOST・別の端末は、相談もメッセージも消せない', !(await ok(deleteDoc(doc(S, 'ckDm/t1')))) && !(await ok(deleteDoc(doc(S, 'ckDm/t1/m/0')))) && !(await ok(deleteDoc(doc(H, 'ckDm/t1')))) && !(await ok(deleteDoc(doc(B, 'ckDm/t1/m/0')))));
  c('報告して対応待ちの相談は、お客さんは消せない', !(await ok(deleteDoc(doc(A, 'ckDm/rep/m/0')))) && !(await ok(deleteDoc(doc(A, 'ckDm/rep')))));
  c('対応済みの報告なら、お客さんが消せる', await ok(wipe(A, 'repDone')));
  c('お客さんは自分の相談を、メッセージごと消せる', await ok(wipe(A, 't1')));
  c('オーナーも消せる（対応待ちの報告も）', await ok(wipe(OW, 'rep')));
  // 読んだ記録
  c('オーナーでも、記録がないと中身を読めない', !(await ok(getDocs(collection(OW, 'ckDm/own/m')))) && !(await ok(getDoc(doc(OW, 'ckDm/own/m/0')))));
  c('報告のない相談にも記録を残せて、残すと読める', await ok(setDoc(doc(OW, 'ckDm/own/olog/' + OWN), { at: serverTimestamp() })) && await ok(getDocs(collection(OW, 'ckDm/own/m'))));
  c('読んだ記録は消せない・直せない', !(await ok(deleteDoc(doc(OW, 'ckDm/own/olog/' + OWN)))) && !(await ok(setDoc(doc(OW, 'ckDm/own/olog/' + OWN), { at: serverTimestamp() }))));
  c('スタッフは記録を見られない', !(await ok(getDocs(collection(S, 'ckDm/own/olog')))));
  // 付け替え
  const list = async (d, id) => { const at = (await getDoc(doc(d, 'ckBind/' + TK))).data().at; return getDocs(query(collection(d, 'ckDm'), where('tk', '==', TK), where('at', '>=', at))); };
  c('付け替える前の端末は、自分の相談の一覧・中身を読める', (await list(A)).size === 1 && await ok(getDocs(collection(A, 'ckDm/own/m'))));
  c('時刻で絞らない一覧は読めない', !(await ok(getDocs(query(collection(A, 'ckDm'), where('tk', '==', TK))))));
  c('DAY HOST が外して、別の端末がひもづく', await ok(setDoc(doc(H, 'ckBind/' + TK), { uids: [], by: 'host1', at: serverTimestamp() })) && await ok(setDoc(doc(B, 'ckBind/' + TK), { uids: ['dev2'], by: 'self', at: serverTimestamp() })));
  c('新しい端末の一覧に、前の相談は出ない', (await list(B)).size === 0);
  c('新しい端末は、前の相談の中身を読めない・書けない・消せない', !(await ok(getDoc(doc(B, 'ckDm/own')))) && !(await ok(getDocs(collection(B, 'ckDm/own/m')))) && !(await ok(setDoc(doc(B, 'ckDm/own/m/z'), { by: 'u', uid: 'dev2', t: 'x', at: serverTimestamp() }))) && !(await ok(deleteDoc(doc(B, 'ckDm/own')))));
  c('新しい端末は、時刻をごまかした一覧も読めない', !(await ok(getDocs(query(collection(B, 'ckDm'), where('tk', '==', TK), where('at', '>=', new Date(0)))))));
  c('担当スタッフは、前の相談を引き続き読める', await ok(getDocs(collection(S, 'ckDm/own/m'))));
  const nb = writeBatch(B), ref = doc(B, 'ckDm/new');
  nb.set(ref, { tk: TK, un: 'U', cno: 'a', cname: '見本', sUid: 'st1', sName: 's', topic: 'skin', st: 'open', last: { by: 'u', t: 'x', at: now }, uRead: now, sRead: 0, byStaff: false, at: serverTimestamp(), upAt: now });
  nb.set(doc(B, 'ckDm/new/m/0'), { by: 'u', uid: 'dev2', t: 'x', at: serverTimestamp() });
  c('新しい端末で、新しい相談を始めて読める', await ok(nb.commit()) && (await list(B)).size === 1 && await ok(getDocs(collection(B, 'ckDm/new/m'))) && await ok(updateDoc(ref, { uRead: now + 1 })));
  // 名簿
  const all = (u) => ok(getDocs(query(collection(as(u), 'checkinUsers'), where('union', '==', 'U'))));
  const own = (u, no) => ok(getDocs(query(collection(as(u), 'checkinUsers'), where('union', '==', 'U'), where('referrerNo', '==', no))));
  for (const [u, n] of [[OWN, 'オーナー'], ['ua', 'ユニオン管理者'], ['ad', '受付管理者'], ['ld', 'リーダー'], ['host1', 'DAY HOST']]) c('名簿を全員分読める：' + n, await all(u));
  for (const [u, n] of [['m1', '一般メンバー'], ['tst', '確認メンバー'], ['st1', '相談スタッフ'], ['ldOff', '止めたアカウント']]) c('名簿を全員分は読めない：' + n, !(await all(u)));
  c('一般メンバーは、自分が紹介した人だけ読める', await own('m1', 'N5') && await ok(getDoc(doc(as('m1'), 'checkinUsers/a'))));
  c('ほかの人が紹介した人・紹介者なしの人は読めない', !(await own('m2', 'N5')) && !(await ok(getDoc(doc(as('m2'), 'checkinUsers/a')))) && !(await own('m1', '')));
  c('受付の番号がない人は、紹介者なしの人も読めない', !(await own('m0', '')) && !(await ok(getDoc(doc(as('m0'), 'checkinUsers/b')))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

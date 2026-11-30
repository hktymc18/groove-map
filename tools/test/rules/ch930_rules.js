// v930（経由の共有でも編集できる）の firestore.rules を、Firestore エミュレータで試す（架空のデータだけ）
//   aaa（持ち主）→ bbb に「編集可」で共有。bbb は aaa の MAP を結合して、自分の MAP を ccc に「編集可」・ddd に「閲覧のみ」で共有。
//   ccc は bbb 経由で aaa の MAP の中身（months・stats・写真）を編集できる。予定・結合の設定・共有の設定はできない。
//   aaa が bbb を閲覧のみにしたら・bbb が ccc を閲覧のみにしたら・aaa が「編集を止める」にしたら、その場で編集できなくなる
//   準備・実行は ckpf109_rules.js と同じ
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, deleteDoc } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'ch930-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  const admin = async (f) => env.withSecurityRulesDisabled(async (cx) => f(cx.firestore()));
  await admin(async (d) => {
    for (const [u, o] of [['aaa', {}], ['bbb', { canMerge: true }], ['ccc', { canMerge: true }], ['ddd', {}], ['eee', {}], ['fff', {}]])
      await setDoc(doc(d, 'users/' + u), Object.assign({ name: '見本 ' + u, union: 'REVE', status: 'active' }, o));
    await setDoc(doc(d, 'maps/aaa/shared/bbb'), { perm: 'edit', recipientUid: 'bbb', derived: false, via: '' });
    await setDoc(doc(d, 'maps/aaa/shared/fff'), { perm: 'view', recipientUid: 'fff', derived: false, via: '' });
    await setDoc(doc(d, 'maps/bbb/shared/ccc'), { perm: 'edit', recipientUid: 'ccc', derived: false, via: '' });
    await setDoc(doc(d, 'maps/bbb/shared/ddd'), { perm: 'view', recipientUid: 'ddd', derived: false, via: '' });
    await setDoc(doc(d, 'maps/fff/shared/eee'), { perm: 'edit', recipientUid: 'eee', derived: false, via: '' });
    await setDoc(doc(d, 'maps/aaa/months/2026.11_current'), { members: [{ id: 'm1', lastName: '見本' }] });
  });
  const F = (u) => env.authenticatedContext(u).firestore();
  const A = F('aaa'), B = F('bbb'), C = F('ccc'), D = F('ddd'), E = F('eee'), FF = F('fff');
  const der = (perm, via) => ({ derived: true, via: via || 'bbb', viaName: '見本 bbb', perm, recipientUid: 'x' });
  const mon = (db, t) => setDoc(doc(db, 'maps/aaa/months/2026.11_current'), { members: [{ id: 'm1', lastName: t }] }, { merge: true });
  console.log('=== ① 配る（bbb が ccc・ddd へ） ===');
  c('bbb は、自分が編集可・ccc に編集可 → ccc へ「編集可」で配れる', await ok(setDoc(doc(B, 'maps/aaa/shared/ccc'), der('edit'))));
  c('bbb は、ddd には閲覧のみで共有 → ddd へ「編集可」では配れない', !(await ok(setDoc(doc(B, 'maps/aaa/shared/ddd'), der('edit')))));
  c('bbb は、ddd へ「閲覧のみ」なら配れる（今まで通り）', await ok(setDoc(doc(B, 'maps/aaa/shared/ddd'), der('view'))));
  c('fff は aaa から閲覧のみ → eee へ「編集可」では配れない', !(await ok(setDoc(doc(FF, 'maps/aaa/shared/eee'), der('edit', 'fff')))));
  console.log('=== ② 経由で編集（ccc） ===');
  c('ccc は aaa の MAP の中身（months）を編集できる', await ok(mon(C, 'C直した')));
  c('ccc は aaa の stats も編集できる', await ok(setDoc(doc(C, 'maps/aaa/stats/2026.11'), { stats: { x: 1 } }, { merge: true })));
  c('ccc は aaa のメンバーの写真（meta/avatars）を変えられる', await ok(setDoc(doc(C, 'maps/aaa/meta/avatars0'), { m1: 'data:x' }, { merge: true })));
  c('ccc は aaa の結合の設定（meta/merged）は変えられない', !(await ok(setDoc(doc(C, 'maps/aaa/meta/merged'), { maps: [] }, { merge: true }))));
  c('ccc は aaa の目標（meta/goals）は変えられない', !(await ok(setDoc(doc(C, 'maps/aaa/meta/goals'), { x: 1 }, { merge: true }))));
  c('ccc は aaa の予定は書けない', !(await ok(setDoc(doc(C, 'maps/aaa/events/e1'), { title: 'x' }))));
  c('ccc は aaa の共有の設定を自分で変えられない（ロックを外す）', !(await ok(setDoc(doc(C, 'maps/aaa/shared/ccc'), { ownerLock: false, perm: 'edit' }, { merge: true }))));
  c('ccc はさらに先（eee）へ「編集可」では配れない（1段だけ）', !(await ok(setDoc(doc(C, 'maps/aaa/shared/eee'), der('edit', 'ccc')))));
  c('ddd（閲覧のみで配られた人）は編集できない', !(await ok(mon(D, 'D'))));
  c('ddd は見られる（今まで通り）', await ok(getDoc(doc(D, 'maps/aaa/months/2026.11_current'))));
  console.log('=== ③ 自分で perm を書きかえても編集できない ===');
  await admin(async (d) => { await setDoc(doc(d, 'maps/aaa/shared/ddd'), der('edit')); });
  c('ddd の配布が「編集可」になっていても、bbb→ddd が閲覧のみなら編集できない', !(await ok(mon(D, 'D2'))));
  console.log('=== ④ その場で止まる ===');
  await admin(async (d) => { await setDoc(doc(d, 'maps/bbb/shared/ccc'), { perm: 'view' }, { merge: true }); });
  c('bbb が ccc を閲覧のみにしたら、ccc は編集できない', !(await ok(mon(C, 'C2'))));
  await admin(async (d) => { await setDoc(doc(d, 'maps/bbb/shared/ccc'), { perm: 'edit' }, { merge: true }); });
  c('（戻すと、また編集できる）', await ok(mon(C, 'C3')));
  await admin(async (d) => { await setDoc(doc(d, 'maps/aaa/shared/bbb'), { perm: 'view' }, { merge: true }); });
  c('aaa が bbb を閲覧のみにしたら、ccc も編集できない', !(await ok(mon(C, 'C4'))));
  c('（その時 bbb は ccc へ「編集可」で配り直せない）', !(await ok(setDoc(doc(B, 'maps/aaa/shared/ccc'), der('edit')))));
  await admin(async (d) => { await setDoc(doc(d, 'maps/aaa/shared/bbb'), { perm: 'edit' }, { merge: true }); });
  c('（戻すと、また編集できる）', await ok(mon(C, 'C5')));
  console.log('=== ⑤ 持ち主が「編集を止める」 ===');
  c('aaa は ccc の経由の編集を止められる', await ok(setDoc(doc(A, 'maps/aaa/shared/ccc'), { perm: 'view', ownerLock: true }, { merge: true })));
  c('止めたら ccc は編集できない', !(await ok(mon(C, 'C6'))));
  c('止めたら ccc は見られる', await ok(getDoc(doc(C, 'maps/aaa/months/2026.11_current'))));
  c('止めたものは bbb が配り直しても変えられない', !(await ok(setDoc(doc(B, 'maps/aaa/shared/ccc'), der('edit')))) && !(await ok(setDoc(doc(B, 'maps/aaa/shared/ccc'), der('view')))));
  c('aaa が許すと、また編集できる', await ok(setDoc(doc(A, 'maps/aaa/shared/ccc'), { perm: 'edit', ownerLock: false }, { merge: true })) && await ok(mon(C, 'C7')));
  console.log('=== ⑥ 無効の人 ===');
  await admin(async (d) => { await setDoc(doc(d, 'users/bbb'), { status: 'disabled' }, { merge: true }); });
  c('経由した bbb が無効になったら、ccc は編集できない', !(await ok(mon(C, 'C8'))));
  await admin(async (d) => { await setDoc(doc(d, 'users/bbb'), { status: 'active' }, { merge: true }); });
  console.log('=== ⑦ 直接の共有は今まで通り ===');
  c('bbb（直接の編集可）は aaa の MAP を編集できる', await ok(mon(B, 'B')));
  c('bbb は aaa の目標（meta）も今まで通り変えられる', await ok(setDoc(doc(B, 'maps/aaa/meta/goals'), { x: 2 }, { merge: true })));
  c('fff（直接の閲覧のみ）は編集できない', !(await ok(mon(FF, 'F'))));
  c('bbb は直接の共有（fff）を経由の共有に書きかえられない', !(await ok(setDoc(doc(B, 'maps/aaa/shared/fff'), der('view')))));
  console.log('=== ⑧ 受付の名簿と紐付いた人（読む回数の上限） ===');
  await admin(async (d) => {
    for (const u of ['aaa', 'bbb', 'ccc']) { await setDoc(doc(d, 'users/' + u), { ckNo: 'N' + u }, { merge: true }); await setDoc(doc(d, 'checkinMembers/N' + u), { union: 'REVE', active: true }); }
  });
  c('3人とも受付の名簿と紐付いていても、ccc は経由で編集できる', await ok(mon(C, 'C9')));
  c('bbb も今まで通り直接で編集できる', await ok(mon(B, 'B2')));
  await admin(async (d) => { await setDoc(doc(d, 'checkinMembers/Nccc'), { active: false }, { merge: true }); });
  c('ccc を受付の名簿で無効にしたら、編集できない', !(await ok(mon(C, 'C10'))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();

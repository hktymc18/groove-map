// 🎧 NAVIGATOR pod の storage.rules を、エミュレータで試す（架空のデータだけ）
//   実行（firebase.json の storage は本番のデプロイ用に bucket を書いた形で、エミュレータは読めないので、別の設定を使う）：
//     echo '{"firestore":{"rules":"firestore.rules"},"storage":{"rules":"storage.rules"}}' > firebase.emu.tmp.json   ← リポジトリの一番上に置く（ルールの場所はこのファイルから数える）
//     npx firebase emulators:exec --config firebase.emu.tmp.json --only firestore,storage --project demo-pod "node tools/test/rules/pod1_storage.js"; rm firebase.emu.tmp.json
//   （firebase-tools・@firebase/rules-unit-testing・firebase は NODE_PATH の場所に入れておく）
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc } = require('firebase/firestore');
const { ref, uploadBytes, getBytes } = require('firebase/storage');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, (e) => { if (process.env.DEBUG) console.log('  ', e.code || e.message); return false; });
const OWNER = 'j2DPDAccCygHmR9i5K3bTvHnH0V2';
(async () => {
  const root = path.join(__dirname, '../../..');
  const env = await initializeTestEnvironment({ projectId: 'demo-pod',
    firestore: { rules: fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
    storage: { rules: fs.readFileSync(path.join(root, 'storage.rules'), 'utf8'), host: '127.0.0.1', port: 9199 } });
  await env.clearFirestore(); await env.clearStorage();
  const AUD = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    for (const u of ['me', 'mgr', 'none', 'off', OWNER]) await setDoc(doc(d, 'users/' + u), { name: '見本', status: u === 'off' ? 'disabled' : 'active' });
    for (const u of ['me', 'off']) await setDoc(doc(d, 'podAccess/' + u), { name: '見本', mgr: false });
    await setDoc(doc(d, 'podAccess/mgr'), { name: '見本', mgr: true });
    await uploadBytes(ref(cx.storage(), 'pod/s1-001-abc.m4a'), AUD, { contentType: 'audio/mp4' });
  });
  const S = (u) => env.authenticatedContext(u).storage();
  const get = (s) => getBytes(ref(s, 'pod/s1-001-abc.m4a'));
  c('聞ける人は音声を取れる', await ok(get(S('me'))));
  c('オーナーは音声を取れる', await ok(get(S(OWNER))));
  c('聞ける人に入っていない人は取れない', !(await ok(get(S('none')))));
  c('退会（無効）の人は取れない', !(await ok(get(S('off')))));
  c('ログインしていない人は取れない', !(await ok(get(env.unauthenticatedContext().storage()))));
  c('運ぶ人は音声を入れられる', await ok(uploadBytes(ref(S('mgr'), 'pod/s1-002-x.m4a'), AUD, { contentType: 'audio/mp4' })));
  c('オーナーは音声を入れられる', await ok(uploadBytes(ref(S(OWNER), 'pod/s1-003-x.m4a'), AUD, { contentType: 'audio/mp4' })));
  c('会員は音声を入れられない', !(await ok(uploadBytes(ref(S('me'), 'pod/s1-004-x.m4a'), AUD, { contentType: 'audio/mp4' }))));
  c('音声でない物は入れられない', !(await ok(uploadBytes(ref(S('mgr'), 'pod/s1-005-x.m4a'), AUD, { contentType: 'image/png' }))));
  c('pod の外には、だれも入れられない', !(await ok(uploadBytes(ref(S(OWNER), 'other/a.m4a'), AUD, { contentType: 'audio/mp4' }))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();

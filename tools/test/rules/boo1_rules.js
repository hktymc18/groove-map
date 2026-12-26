// 💬 マイブー（/myboo/）の firestore.rules を、エミュレータで試す（架空のデータだけ）
//   使える人・運ぶ人・退会・名簿で無効／キャラは公開だけ読める・運ぶ人だけ書ける／
//   会話・覚え書き・使った量・振り返りはアプリから書けない（関数だけ）・本人だけ読める・消せる
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, deleteDoc, collection, getDocs, query, where, serverTimestamp } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
const OWNER = 'j2DPDAccCygHmR9i5K3bTvHnH0V2';
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'boo-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    for (const u of ['me', 'you', 'mgr', 'none', 'off', 'roster', OWNER]) await setDoc(doc(d, 'users/' + u), { name: '見本 ' + u, status: u === 'off' ? 'disabled' : 'active', ckNo: u === 'roster' ? 'X1' : '' });
    await setDoc(doc(d, 'checkinMembers/X1'), { no: 'X1', active: false });
    for (const u of ['me', 'you', 'off', 'roster']) await setDoc(doc(d, 'booAccess/' + u), { name: '見本', mgr: false });
    await setDoc(doc(d, 'booAccess/mgr'), { name: '見本 運ぶ人', mgr: true });
    await setDoc(doc(d, 'booChars/c1'), { name: '架空のお客さん役', role: 'partner', prompt: '架空', pub: true });
    await setDoc(doc(d, 'booChars/draft'), { name: '準備中', role: 'partner', prompt: '下書き', pub: false });
    await setDoc(doc(d, 'booThreads/me_c1'), { uid: 'me', cid: 'c1', msgs: [{ r: 'u', t: 'こんにちは' }], n: 1 });
    await setDoc(doc(d, 'booThreads/you_c1'), { uid: 'you', cid: 'c1', msgs: [], n: 0 });
    await setDoc(doc(d, 'booMemo/me'), { uid: 'me', text: '・架空のメモ' });
    await setDoc(doc(d, 'booUse/me_20261217'), { uid: 'me', day: '20261217', n: 3 });
    await setDoc(doc(d, 'booReviews/me_1'), { uid: 'me', cid: 'c1', summary: '架空' });
    await setDoc(doc(d, 'booReviews/you_1'), { uid: 'you', cid: 'c1', summary: '架空' });
  });
  const F = (u) => env.authenticatedContext(u).firestore();
  const ME = F('me'), MGR = F('mgr'), NONE = F('none'), OFF = F('off'), ROSTER = F('roster'), OWN = F(OWNER);
  const ANON = env.authenticatedContext('anon1', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
  const T = serverTimestamp;
  const ch = (o) => Object.assign({ name: '新しいキャラ', role: 'partner', prompt: '架空の設定', pub: false, by: 'mgr', at: T() }, o || {});

  // キャラを読む
  c('使える人は公開のキャラを一覧で読める（pub で絞る）', await ok(getDocs(query(collection(ME, 'booChars'), where('pub', '==', true)))));
  c('使える人は準備中のキャラを読めない', !(await ok(getDoc(doc(ME, 'booChars/draft')))));
  c('絞らない一覧は読めない（準備中が混ざるため）', !(await ok(getDocs(collection(ME, 'booChars')))));
  c('運ぶ人は準備中のキャラも読める', await ok(getDoc(doc(MGR, 'booChars/draft'))));
  c('使える人に入っていない人は読めない', !(await ok(getDoc(doc(NONE, 'booChars/c1')))));
  c('退会（無効）の人は読めない', !(await ok(getDoc(doc(OFF, 'booChars/c1')))));
  c('名簿で無効の人は読めない', !(await ok(getDoc(doc(ROSTER, 'booChars/c1')))));
  c('匿名ログインは読めない', !(await ok(getDoc(doc(ANON, 'booChars/c1')))));
  c('オーナーは booAccess が無くても読める', await ok(getDoc(doc(OWN, 'booChars/draft'))));

  // キャラを書く
  c('会員はキャラを書けない', !(await ok(setDoc(doc(ME, 'booChars/x1'), ch({ by: 'me' })))));
  c('運ぶ人はキャラを書ける', await ok(setDoc(doc(MGR, 'booChars/x2'), ch())));
  c('決まっていない役（role）は書けない', !(await ok(setDoc(doc(MGR, 'booChars/x3'), ch({ role: 'boss' })))));
  c('知らない項目は書けない', !(await ok(setDoc(doc(MGR, 'booChars/x4'), ch({ secret: 1 })))));
  c('設定文が長すぎると書けない（8000字まで）', !(await ok(setDoc(doc(MGR, 'booChars/x5'), ch({ prompt: 'あ'.repeat(8001) })))));
  c('名前が空だと書けない', !(await ok(setDoc(doc(MGR, 'booChars/x6'), ch({ name: '' })))));
  c('運ぶ人はキャラを消せる', await ok(deleteDoc(doc(MGR, 'booChars/x2'))));

  // 使える人の印
  c('運ぶ人は使える人を足せる', await ok(setDoc(doc(MGR, 'booAccess/none'), { name: '見本', mgr: false, by: 'mgr', at: T() })));
  c('運ぶ人は別の運ぶ人を作れない', !(await ok(setDoc(doc(MGR, 'booAccess/z1'), { name: '見本', mgr: true, by: 'mgr', at: T() }))));
  c('オーナーは運ぶ人を作れる', await ok(setDoc(doc(OWN, 'booAccess/z2'), { name: '見本', mgr: true, by: OWNER, at: T() })));
  c('会員は使える人を足せない', !(await ok(setDoc(doc(ME, 'booAccess/z3'), { name: '見本', mgr: false, by: 'me', at: T() }))));
  c('本人は自分の印を読める', await ok(getDoc(doc(ME, 'booAccess/me'))));
  c('ほかの人の印は読めない', !(await ok(getDoc(doc(ME, 'booAccess/you')))));

  // 会話
  c('本人は自分の会話を読める', await ok(getDoc(doc(ME, 'booThreads/me_c1'))));
  c('ほかの人の会話は読めない', !(await ok(getDoc(doc(ME, 'booThreads/you_c1')))));
  c('運ぶ人でもほかの人の会話は読めない', !(await ok(getDoc(doc(MGR, 'booThreads/me_c1')))));
  c('アプリから会話を書けない（Claude の発言を作れない）', !(await ok(setDoc(doc(ME, 'booThreads/me_c2'), { uid: 'me', cid: 'c2', msgs: [{ r: 'a', t: 'にせの返事' }], n: 1 }))));
  c('退会した人は自分の会話も読めない', !(await ok(getDoc(doc(OFF, 'booThreads/me_c1')))));
  c('本人は自分の会話を消せる（最初から話す）', await ok(deleteDoc(doc(ME, 'booThreads/me_c1'))));

  // 覚え書き
  c('本人は覚え書きを読める', await ok(getDoc(doc(ME, 'booMemo/me'))));
  c('ほかの人の覚え書きは読めない', !(await ok(getDoc(doc(MGR, 'booMemo/me')))));
  c('アプリから覚え書きを書けない', !(await ok(setDoc(doc(ME, 'booMemo/me'), { uid: 'me', text: '書きかえ' }))));
  c('本人は覚え書きを消せる（「忘れて」）', await ok(deleteDoc(doc(ME, 'booMemo/me'))));

  // 使った量・振り返り
  c('本人は自分の使った量を読める', await ok(getDoc(doc(ME, 'booUse/me_20261217'))));
  c('運ぶ人は使った量を読める', await ok(getDoc(doc(MGR, 'booUse/me_20261217'))));
  c('使った量はアプリから書けない（上限を外せない）', !(await ok(setDoc(doc(ME, 'booUse/me_20261217'), { uid: 'me', day: '20261217', n: 0 }))));
  c('本人は自分の振り返りを読める', await ok(getDoc(doc(ME, 'booReviews/me_1'))));
  c('ほかの会員の振り返りは読めない', !(await ok(getDoc(doc(ME, 'booReviews/you_1')))));
  c('運ぶ人は振り返りを読める', await ok(getDoc(doc(MGR, 'booReviews/you_1'))));
  c('アプリから振り返りを書けない', !(await ok(setDoc(doc(ME, 'booReviews/me_2'), { uid: 'me', cid: 'c1', summary: 'にせ' }))));
  c('ほかの人の振り返りは消せない', !(await ok(deleteDoc(doc(ME, 'booReviews/you_1')))));
  c('本人は自分の振り返りを消せる', await ok(deleteDoc(doc(ME, 'booReviews/me_1'))));

  const vch = (o) => Object.assign({ name: '架空', role: 'partner', prompt: '架空', pub: false, by: 'mgr', at: serverTimestamp() }, o);
  c('運ぶ人はキャラに声を付けられる', await ok(setDoc(doc(MGR, 'booChars/v1'), vch({ voice: 'google:Kore' }))));
  c('声が文字でなければ書けない', !(await ok(setDoc(doc(MGR, 'booChars/v2'), vch({ voice: 5 })))));
  c('運ぶ人でなければ声を変えられない', !(await ok(setDoc(doc(ME, 'booChars/c1'), vch({ voice: 'google:Kore' })))));
  // 画面（myboo/myboo.js）が開いた時に読む一覧（v958）
  c('会員は公開のキャラだけの一覧を読める（pub で絞る）', await ok(getDocs(query(collection(ME, 'booChars'), where('pub', '==', true)))));
  c('会員は絞らずにキャラの一覧を読めない（準備中が混ざるため）', !(await ok(getDocs(collection(ME, 'booChars')))));
  c('運ぶ人はキャラの一覧を全部読める', await ok(getDocs(collection(MGR, 'booChars'))));
  c('本人は自分の会話の一覧を読める（uid で絞る）', await ok(getDocs(query(collection(ME, 'booThreads'), where('uid', '==', 'me')))));
  c('ほかの人の会話の一覧は読めない', !(await ok(getDocs(query(collection(ME, 'booThreads'), where('uid', '==', 'you'))))));
  c('まだ覚え書きの無い本人も、自分の覚え書きを読みに行ける', await ok(getDoc(doc(MGR, 'booMemo/mgr'))));

  await env.cleanup();
  console.log(fails ? 'NG ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + (e && e.stack)); process.exit(1); });

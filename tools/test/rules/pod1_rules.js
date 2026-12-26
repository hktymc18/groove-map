// 🎧 NAVIGATOR pod（/pod/）の firestore.rules を、エミュレータで試す（架空のデータだけ）
//   聞ける人・運ぶ人・退会した人／タイトルで解禁（音声の場所 podSrc は段階が足りる人だけ）／鍵なし（どの回も最初から記録できる）／点数は正解と合っている時だけ／合格は5問全部正解の時だけ
const fs = require('fs'), path = require('path');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, getDocs, serverTimestamp } = require('firebase/firestore');
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const ok = p => p.then(() => true, () => false);
const _e = console.error; console.error = (...a) => { if (!/PERMISSION_DENIED|evaluation error/.test(String(a[0]) + String(a[1] || ''))) _e(...a); };
const OWNER = 'j2DPDAccCygHmR9i5K3bTvHnH0V2';
(async () => {
  const env = await initializeTestEnvironment({ projectId: 'pod-test', firestore: { rules: fs.readFileSync(path.join(__dirname, '../../../firestore.rules'), 'utf8'), host: '127.0.0.1', port: +(process.env.PORT || 8089) } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    for (const u of ['me', 'mgr', 'none', 'off', 'roster', OWNER]) await setDoc(doc(d, 'users/' + u), { name: '見本 ' + u, status: u === 'off' ? 'disabled' : 'active', ckNo: u === 'roster' ? 'X1' : '' });
    await setDoc(doc(d, 'checkinMembers/X1'), { no: 'X1', active: false });
    for (const u of ['me', 'off', 'roster']) await setDoc(doc(d, 'podAccess/' + u), { name: '見本', mgr: false });
    await setDoc(doc(d, 'podAccess/mgr'), { name: '見本 運ぶ人', mgr: true });
    await setDoc(doc(d, 'podSeries/s1'), { title: '架空シリーズ', order: 1 });
    await setDoc(doc(d, 'podEps/s1-001'), { sid: 's1', no: 1, title: '第1回', prev: '', qs: [], qn: 5 });
    await setDoc(doc(d, 'podEps/s1-002'), { sid: 's1', no: 2, title: '第2回', prev: 's1-001', qs: [], qn: 5 });
    // 問題の無い回（音声だけ）
    await setDoc(doc(d, 'podEps/ea'), { sid: 's2', no: 1, title: '音声だけ1', prev: '', qs: [], qn: 0 });
    await setDoc(doc(d, 'podEps/eb'), { sid: 's2', no: 2, title: '音声だけ2', prev: 'ea', qs: [], qn: 0 });
    await setDoc(doc(d, 'podAccess/me2'), { name: '見本', mgr: false });
    await setDoc(doc(d, 'users/me2'), { name: '見本 me2', status: 'active' });
    await setDoc(doc(d, 'podKeys/s1-001'), { a: [0, 1, 2, 0, 1] });
    await setDoc(doc(d, 'podKeys/s1-002'), { a: [2, 2, 2, 2, 2] });
  });
  const F = (u) => env.authenticatedContext(u).firestore();
  const ME = F('me'), MGR = F('mgr'), NONE = F('none'), OFF = F('off'), ROSTER = F('roster'), OWN = F(OWNER);
  const T = serverTimestamp;
  // 読む
  c('聞ける人は回の一覧を読める', await ok(getDocs(collection(ME, 'podEps'))));
  c('聞ける人はシリーズを読める', await ok(getDocs(collection(ME, 'podSeries'))));
  c('聞ける人に入っていない人は読めない', !(await ok(getDocs(collection(NONE, 'podEps')))));
  c('退会（無効）の人は読めない', !(await ok(getDocs(collection(OFF, 'podEps')))));
  c('名簿で無効の人は読めない', !(await ok(getDocs(collection(ROSTER, 'podEps')))));
  c('ログインしていない人は読めない', !(await ok(getDocs(collection(env.unauthenticatedContext().firestore(), 'podEps')))));
  c('オーナーは podAccess が無くても読める', await ok(getDocs(collection(OWN, 'podEps'))));
  c('会員は正解を読めない', !(await ok(getDoc(doc(ME, 'podKeys/s1-001')))));
  c('運ぶ人は正解を読める', await ok(getDoc(doc(MGR, 'podKeys/s1-001'))));
  // 入れる
  c('会員は回を書けない', !(await ok(setDoc(doc(ME, 'podEps/s1-003'), { sid: 's1', no: 3 }))));
  c('運ぶ人は回を書ける', await ok(setDoc(doc(MGR, 'podEps/s1-009'), { sid: 's1', no: 9, prev: '' })));
  c('運ぶ人は正解を書ける', await ok(setDoc(doc(MGR, 'podKeys/s1-009'), { a: [0, 0, 0, 0, 0] })));
  c('運ぶ人は聞ける人を足せる', await ok(setDoc(doc(MGR, 'podAccess/none'), { name: '見本', mgr: false, by: 'mgr', at: T() })));
  c('運ぶ人は別の運ぶ人を作れない', !(await ok(setDoc(doc(MGR, 'podAccess/x2'), { name: '見本', mgr: true, by: 'mgr', at: T() }))));
  c('オーナーは運ぶ人を作れる', await ok(setDoc(doc(OWN, 'podAccess/x3'), { name: '見本', mgr: true, by: OWNER, at: T() })));
  c('運ぶ人は、運ぶ人の印を外せない', !(await ok(deleteDoc(doc(MGR, 'podAccess/x3')))));
  c('会員は聞ける人を足せない', !(await ok(setDoc(doc(ME, 'podAccess/x4'), { name: '見本', mgr: false, by: 'me', at: T() }))));
  c('会員は自分の印を読める', await ok(getDoc(doc(ME, 'podAccess/me'))));
  c('会員は他人の印を読めない', !(await ok(getDoc(doc(ME, 'podAccess/mgr')))));
  // 記録
  const P1 = doc(ME, 'podProg/me_s1-001'), P2 = doc(ME, 'podProg/me_s1-002');
  const base = (eid, x) => Object.assign({ uid: 'me', eid, sid: 's1', pos: 10, far: 10, dur: 360, at: T() }, x || {});
  c('鍵なし：第2回も最初から記録できる（前の回の合格は要らない）', await ok(setDoc(P2, base('s1-002'))));
  c('他人の名前で記録できない', !(await ok(setDoc(doc(ME, 'podProg/mgr_s1-001'), Object.assign(base('s1-001'), { uid: 'mgr' })))));
  c('第1回は最初から記録できる', await ok(setDoc(P1, base('s1-001'))));
  c('聞き終わる前はテストの点を書けない', !(await ok(updateDoc(P1, { ans: [0, 1, 2, 0, 1], score: 5, tries: 1, at: T() }))));
  c('最初から合格は付けられない', !(await ok(updateDoc(P1, { passedAt: T(), at: T() }))));
  c('聞き終わりを付けられる', await ok(updateDoc(P1, { heardAt: T(), far: 330, pos: 330, at: T() })));
  c('聞き終わりは変えられない', !(await ok(updateDoc(P1, { heardAt: null, at: T() }))));
  c('点数のうそは断られる（2問正解で5点と書く）', !(await ok(updateDoc(P1, { ans: [0, 1, 0, 1, 0], score: 5, tries: 1, at: T() }))));
  c('2問正解は2点として書ける', await ok(updateDoc(P1, { ans: [0, 1, 0, 1, 0], score: 2, tries: 1, at: T() })));
  c('2問正解では合格を付けられない', !(await ok(updateDoc(P1, { ans: [0, 1, 0, 1, 0], score: 2, tries: 2, passedAt: T(), at: T() }))));
  c('回数を飛ばせない', !(await ok(updateDoc(P1, { ans: [0, 1, 2, 0, 0], score: 4, tries: 5, at: T() }))));
  c('全部正解なら合格を付けられる', await ok(updateDoc(P1, { ans: [0, 1, 2, 0, 1], score: 5, tries: 2, passedAt: T(), at: T() })));
  c('合格は消せない', !(await ok(updateDoc(P1, { passedAt: null, at: T() }))));
  c('合格の後も聞き直しの位置は書ける', await ok(updateDoc(P1, { pos: 20, at: T() })));
  c('記録は消せない', !(await ok(deleteDoc(P1))));
  c('自分の記録は読める', await ok(getDoc(P1)));
  c('他人の記録は読めない', !(await ok(getDoc(doc(F('none'), 'podProg/me_s1-001')))));
  c('運ぶ人は記録を読める（リーダー用の画面のため）', await ok(getDoc(doc(MGR, 'podProg/me_s1-001'))));
  const r = await getDoc(doc(MGR, 'podProg/me_s1-001')).catch(() => null);
  c('記録に、合格・回数・点数が残る', r && r.data().passedAt && r.data().tries === 2 && r.data().score === 5 && r.data().heardAt);
  // 問題の無い回
  const A = doc(ME, 'podProg/me_ea'), B = doc(ME, 'podProg/me_eb');
  const b2 = (eid, x) => Object.assign({ uid: 'me', eid, sid: 's2', pos: 10, far: 10, dur: 360, at: T() }, x || {});
  c('問題の無い回：どの回も最初から記録できる', await ok(setDoc(B, b2('eb'))) && await ok(setDoc(A, b2('ea'))));
  c('問題の無い回：聞き終わりを付けられる', await ok(updateDoc(A, { heardAt: T(), far: 330, at: T() })));
  c('問題の無い回ではテストの点を書けない（正解が無い）', !(await ok(updateDoc(A, { ans: [0, 0, 0, 0, 0], score: 0, tries: 1, at: T() }))));
  // 🔒 タイトルで解禁：音声の場所（podSrc）は、受付の名簿のタイトルが足りる人だけ
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    const ppl = { tbm: '', tbr: 'N-BR', tgold: 'N-GOLD', tgrade: 'N-GR', truby: 'N-RUBY', tdia: 'N-DIA', tnolink: '', ttest: '', tbadge: 'N-OLD' };
    for (const u of Object.keys(ppl)) { await setDoc(doc(d, 'users/' + u), { name: '見本 ' + u, status: 'active', ckNo: ppl[u] }); await setDoc(doc(d, 'podAccess/' + u), { name: '見本', mgr: false, all: u === 'ttest' }); }
    await setDoc(doc(d, 'checkinMembers/N-BR'), { no: 'N-BR', cardTitle: 'BR' });
    await setDoc(doc(d, 'checkinMembers/N-GOLD'), { no: 'N-GOLD', cardTitle: 'GOLD' });
    await setDoc(doc(d, 'checkinMembers/N-GR'), { no: 'N-GR', grade: 'JETCLUB' });
    await setDoc(doc(d, 'checkinMembers/N-RUBY'), { no: 'N-RUBY', cardTitle: 'RUBY' });
    await setDoc(doc(d, 'checkinMembers/N-DIA'), { no: 'N-DIA', cardTitle: 'DIAMOND', grade: 'BR' });
    await setDoc(doc(d, 'checkinMembers/N-OLD'), { no: 'N-OLD', badge: 'RUBY' });
    await setDoc(doc(d, 'podSrc/v0'), { path: 'pod/v0.m4a', lv: 0 });
    await setDoc(doc(d, 'podSrc/v1'), { path: 'pod/v1.m4a', lv: 1 });
    await setDoc(doc(d, 'podSrc/v2'), { path: 'pod/v2.m4a', lv: 2 });
  });
  const can = async (u, eid) => ok(getDoc(doc(F(u), 'podSrc/' + eid)));
  const lvOf = async (u) => (await can(u, 'v2')) ? 2 : (await can(u, 'v1')) ? 1 : (await can(u, 'v0')) ? 0 : -1;
  c('タイトルなし（名簿と紐付いている・タイトル空）：BM の回だけ', await lvOf('tbm') === 0);
  c('名簿と紐付いていない人：BM の回だけ', await lvOf('tnolink') === 0);
  c('BR：BR の回まで（ルビーの回は読めない）', await lvOf('tbr') === 1);
  c('GOLD：BR の回まで', await lvOf('tgold') === 1);
  c('タイトルが空でもグレード JETCLUB なら BR の回まで', await lvOf('tgrade') === 1);
  c('RUBY：すべて', await lvOf('truby') === 2);
  c('DIAMOND：すべて', await lvOf('tdia') === 2);
  c('古い形（badge に RUBY）：すべて', await lvOf('tbadge') === 2);
  c('テスター（podAccess.all）：タイトルに関係なくすべて', await lvOf('ttest') === 2);
  c('オーナー：すべて', await lvOf(OWNER) === 2);
  c('聞ける人でない人は BM の回の場所も読めない', await lvOf('none') === -1 || !(await can('x9', 'v0')));
  c('会員は音声の場所の一覧を読めない', !(await ok(getDocs(collection(F('truby'), 'podSrc')))));
  c('運ぶ人は音声の場所の一覧を読める', await ok(getDocs(collection(MGR, 'podSrc'))));
  c('会員は音声の場所を書けない', !(await ok(setDoc(doc(F('truby'), 'podSrc/v9'), { path: 'x', lv: 0 }))));
  c('会員は自分をテスターにできない', !(await ok(updateDoc(doc(F('tbm'), 'podAccess/tbm'), { all: true }))));
  c('運ぶ人はテスターを付けられる', await ok(setDoc(doc(MGR, 'podAccess/tbm'), { name: '見本', mgr: false, all: true, by: 'mgr', at: T() })));
  c('テスターにした人は、すべて聞ける', await lvOf('tbm') === 2);
  // 名簿で RUBY から外すと、すぐ読めなくなる
  await env.withSecurityRulesDisabled(async (cx) => { await setDoc(doc(cx.firestore(), 'checkinMembers/N-RUBY'), { no: 'N-RUBY', cardTitle: 'LAPIS' }); });
  c('名簿のタイトルを下げると、ルビーの回は読めなくなる', await lvOf('truby') === 1);
  // 退会したら記録も書けない
  c('退会（無効）の人は記録を書けない', !(await ok(setDoc(doc(OFF, 'podProg/off_s1-001'), Object.assign(base('s1-001'), { uid: 'off' })))));
  await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();

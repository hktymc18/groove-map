// v929：受付で登録された研修生を、自動でMAPに入れる（紹介者の下）。架空のデータだけ
const T = require('../lib/head.js')();
const { w, c, sleep } = T;
T.run(async () => {
  T.login();
  w.currentUser.union = 'REVE';
  if (!w.firebase.firestore.Timestamp) w.firebase.firestore.Timestamp = { fromMillis: (ms) => ({ ms, toMillis: () => ms }) };
  const toasts = []; w.toast = (t) => toasts.push(t);
  w.autoSave = () => {}; w.renderCurrentView = () => {};
  w._ckUnionsList = () => Promise.resolve([{ id: 'REVE', area: '' }]);
  w._ckPickUnion = () => 'REVE';
  w.state.currentMonth = w.currentMonthStr();
  const M = (id, ln, fn, t, o) => Object.assign({ id, lastName: ln, firstName: fn, title: t, parentId: 'r', mapType: 'both', traineeHistory: [] }, o || {});
  const base = () => [M('r', '見本', '親', 'ゴールド', { parentId: '' }), M('p', '見本', '紹介', 'B3'),
    M('x1', '見本', '同名', 'B1'), M('x2', '見本', '同名', 'B2'), M('gone', '見本', '消した', '', { trainee: true, checkinNo: '9', deleted: true })];
  const now = Date.now();
  const R = (no, name, ref, o) => Object.assign({ no, name, referrer: ref, trainee: true, active: true, union: 'REVE', createdAt: { toMillis: () => now - 3600000 + (+no) } }, o || {});
  console.log('=== ① 置き方（_ckNewTrPlace） ===');
  w.state.members = base();
  const seen = {};
  const o = w._ckNewTrPlace([R('1', '架空 一郎', '見本 紹介'), R('2', '架空 二郎', '見本 紹介さん'), R('3', '架空 三郎', '見本 同名'),
    R('4', '架空 四郎', 'だれか 知らない'), R('5', '架空 五郎', '架空 一郎'), R('9', '見本 消した', '見本 紹介')].map((r) => Object.assign(r, { _at: r.createdAt.toMillis() })), seen);
  const by = (no) => w.state.members.find((m) => m.checkinNo === no && !m.deleted);
  c('紹介者がMAPに1人だけ → その人の下に研修生として入る', by('1') && by('1').parentId === 'p' && by('1').trainee === true && by('1').lastName === '架空');
  c('紹介者に「さん」が付いていても見つける', by('2') && by('2').parentId === 'p');
  c('同じ名前が2人いる紹介者 → 入れない（決められない）', !by('3') && o.left.some((r) => r.no === '3'));
  c('紹介者がMAPにいない → 入れない', !by('4') && o.left.some((r) => r.no === '4'));
  const one = by('1');
  c('研修生が紹介した研修生も、紹介者（今入れた人）の下に入る', by('5') && by('5').parentId === one.id);
  c('MAPから消した人（番号が残っている）は入れ直さない', w.state.members.filter((m) => m.checkinNo === '9').length === 1);
  c('入れた・もういる人は見た印、決められなかった人は印なし（あとでやり直す）', seen['1'] && seen['9'] && !seen['3'] && !seen['4'], JSON.stringify(seen));
  c('件数：3人入れて、2人決められない', o.add.length === 3 && o.left.length === 2);
  console.log('=== ② MAPを開いた時（ckNewTrAuto） ===');
  w.state.members = base();
  let docs = [R('11', '架空 十一', '見本 紹介'), R('12', '架空 十二', 'だれか 知らない'), R('13', '架空 十三', '見本 紹介', { trainee: false }),
    R('14', '架空 十四', '見本 紹介', { active: false })];
  const Q = [];
  w.db = Object.assign({}, w.db, { collection: (n) => { const q = { w: [], where: (k, op, v) => { q.w.push([k, op, v]); return q; }, get: () => { Q.push({ n, w: q.w }); return Promise.resolve({ forEach: (f) => docs.forEach((d) => f({ id: d.no, data: () => Object.assign({}, d) })) }); } }; return q; } });
  try { w.localStorage.clear(); } catch (e) {}
  w.ckNewTrAuto(); await sleep(60);
  c('受付の名簿を「自分のユニオン・最近登録された人」だけで読む', Q.length === 1 && Q[0].n === 'checkinMembers' && Q[0].w[0][0] === 'union' && Q[0].w[0][2] === 'REVE' && Q[0].w[1][0] === 'createdAt' && Q[0].w[1][1] === '>=', JSON.stringify(Q));
  const since = Q[0].w[1][2].ms;
  // ページの中の時計（テストでは日付を固定している）で比べる（前は実際の今日で比べていて、日がたつと落ちた）
  const wnow = w.Date.now();
  c('読むのは v929 を出した日から・14日以内', since >= w.CK_NEWTR_FROM && since >= wnow - 14 * 86400000 - 60000 && since === Math.max(w.CK_NEWTR_FROM, since), JSON.stringify([since, w.CK_NEWTR_FROM, wnow]));
  c('研修生だけ入れる（正規メンバー・無効の人は入れない）', w.state.members.some((m) => m.checkinNo === '11') && !w.state.members.some((m) => m.checkinNo === '13' || m.checkinNo === '14'));
  c('入れたらお知らせ（名前と「紹介者の下」）', toasts.some((t) => /研修生を MAP に入れました：架空 十一（紹介者の下）/.test(t)), toasts.join(' / '));
  await sleep(3700);
  c('決められなかった人もお知らせ（名簿から追加 で選べる）', toasts.some((t) => /研修生 1人は、紹介者が MAP で1人に決まらない/.test(t)), toasts.join(' / '));
  const nT = toasts.length;
  w.ckNewTrAuto(); await sleep(60);
  c('5分以内にもう一度開いても読まない', Q.length === 1);
  w.ckNewTrAuto(true); await sleep(60);
  c('2回目：同じ人を2回入れない・決められない人のお知らせも1回だけ', Q.length === 2 && w.state.members.filter((m) => m.checkinNo === '11').length === 1 && toasts.length === nT, toasts.slice(nT).join(' / '));
  // MAPから完全に消しても、入れ直さない
  w.state.members = w.state.members.filter((m) => m.checkinNo !== '11');
  w.ckNewTrAuto(true); await sleep(60);
  c('一度入れた人は、MAPから消したら入れ直さない', !w.state.members.some((m) => m.checkinNo === '11'));
  // 紹介者がMAPに入ったら、決められなかった人を入れる
  w.state.members.push(M('q', 'だれか', '知らない', 'B1'));
  w.ckNewTrAuto(true); await sleep(60);
  const t12 = w.state.members.find((m) => m.checkinNo === '12');
  c('紹介者がMAPに入ったら、次に開いた時にその下へ入る', t12 && t12.parentId === 'q');
  console.log('=== ③ 入れない時 ===');
  const nQ = Q.length;
  w.state.currentMonth = '2020.01'; w.ckNewTrAuto(true); await sleep(30);
  c('前の月を見ている時は読まない・入れない', Q.length === nQ);
  w.state.currentMonth = w.currentMonthStr();
  w.viewingOwnerUid = 'someone'; w.ckNewTrAuto(true); await sleep(30);
  c('ほかの人のMAPを見ている時は読まない', Q.length === nQ);
  w.viewingOwnerUid = null;
  w.state.isEditor = false; w.ckNewTrAuto(true); await sleep(30);
  c('編集できない時は読まない', Q.length === nQ);
  w.state.isEditor = true;
  console.log('=== ④ 名簿から追加（今まで通り） ===');
  w._ckLink = { adds: [{ r: { no: '201', name: '架空 手動', trainee: true, referrer: '見本 紹介' }, pid: 'p', on: true }] };
  w.ckLinkLoad = () => {};
  w.ckAddApply();
  const N = w.state.members.find((m) => m.checkinNo === '201');
  c('名簿から追加も今まで通り紹介者の下に入る', N && N.parentId === 'p' && N.trainee === true);
});

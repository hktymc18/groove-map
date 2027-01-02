/* 🎧 NAVIGATOR pod — 勉強用の音声（ナギとユイ）を聞くアプリ
 * ・ログインは NAVIGATOR と同じ（Firebase プロジェクト hotlist-21865 のアカウント）
 * ・聞ける人＝オーナー、または podAccess/{uid} がある人。退会（users.status=='disabled'）・名簿で無効の人はルールで読めない
 * ・1回目は早送り・速さの変更ができない（戻す・止めるはOK）。9割聞くと「聞き終わり」（podProg.heardAt）
 * ・音声が主。問題（確認テスト）は、あとから回ごとに足す（無い回もある）
 *   鍵はない：公開した回は、最初から全部聞ける（2026/12 オーナーの判断）
 *   問題のある回は、聞き終わると確認テスト（5問・3択。毎回シャッフル）を受けられる。5問全部正解で合格（podProg.passedAt）
 *   アプリは正解を知らない。点数は「ルールが正解と照らして合っている時だけ書ける」ので、5点から順に書いてみて通った点が点数
 * ・データの形と権限は firestore.rules の「NAVIGATOR pod」と storage.rules
 * ・タイトルで解禁（2026/12）：シリーズに段階（lv 0=BM・1=BR・2=ルビー）。本人の段階は、受付の名簿のタイトル
 *   （users.ckNo → checkinMembers の cardTitle／グレード）で決まる。テスター（podAccess.all）・運ぶ人・オーナーは全部。
 *   開いていない回は題名と🔒だけ。音声の場所は podSrc/{eid}（段階が足りる人だけ読める＝ルール）に分けて置く
 * ・運ぶ人（オーナー・podAccess.mgr）は ⚙ から：音声を入れる（ファイル名からシリーズ・回・タイトル）・シリーズと回の編集と並べ替え・
 *   回ごとの問題づくり・問題CSV（任意）・公開・聞ける人・記録
 */
'use strict';
const APP_VER = 'pod v16';
const OWNERS = ['j2DPDAccCygHmR9i5K3bTvHnH0V2', 'E4WT7EHai5c6WANUgASz42Euu1y1'];
const HEARD_RATIO = 0.9;      // 9割聞いたら聞き終わり
const SAVE_EVERY = 60000;     // 再生中、記録を書く間隔（ミリ秒）
const RATES = [1, 1.25, 1.5, 1.75, 2];
// 段階（シリーズの lv）。受付の名簿のタイトルで決まる（firestore.rules の podRank と同じ）
const LV_NAME = ['BM', 'BR', 'ルビー'];
const T_RUBY = ['RUBY', 'EMERALD', 'DIAMOND', 'BLUE DIAMOND', 'TEAM ELITE'], T_BR = ['BR', 'GOLD', 'LAPIS'];
const G_BR = ['BR', 'JETCLUB', 'ゴールド', 'プラチナ', 'ブラック'];   // タイトルが空でも、グレードが BR・JETCLUB（旧名も）なら BR
function rankOf(m) {
  if (!m) return 0;
  const t = m.cardTitle || m.badge || '';
  if (T_RUBY.indexOf(t) >= 0) return 2;
  return (T_BR.indexOf(t) >= 0 || G_BR.indexOf(m.grade || '') >= 0) ? 1 : 0;
}
function titleOf(m) { const t = m && (m.cardTitle || m.badge || ''); return T_RUBY.concat(T_BR).indexOf(t) >= 0 ? t : (m && G_BR.indexOf(m.grade || '') >= 0 ? 'BR（グレード）' : ''); }

// 手元の確かめ（localhost で ?emu=1）の時だけ、本物ではなくエミュレータにつなぐ（tools/test/pod/pod_e2e.js）
const EMU = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && /[?&]emu=1/.test(location.search);
firebase.initializeApp({
  apiKey: 'AIzaSyBHLz19p4wsSi043V0hhE-Crjwv6VBKBro',
  authDomain: 'hotlist-21865.firebaseapp.com',
  projectId: EMU ? 'demo-pod' : 'hotlist-21865',
  storageBucket: EMU ? 'demo-pod.appspot.com' : 'hotlist-21865.firebasestorage.app',
  messagingSenderId: '565556414915',
  appId: '1:565556414915:web:f8c3489260e8d9d6e49576'
});
const auth = firebase.auth(), db = firebase.firestore(), storage = firebase.storage();
const FV = firebase.firestore.FieldValue;
if (EMU) {
  auth.useEmulator('http://127.0.0.1:9099'); db.useEmulator('127.0.0.1', 8080); storage.useEmulator('127.0.0.1', 9199);
}

const st = { user: null, prof: null, mgr: false, owner: false, lv: 0, all: false, title: '', series: [], eps: [], src: {}, prog: {}, loaded: false, test: null, adm: {} };
const $ = (id) => document.getElementById(id);
const au = $('au');

// ---------- 小物 ----------
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmt(sec) { sec = Math.max(0, Math.floor(sec || 0)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function rnd(n) { const b = new Uint8Array(n); crypto.getRandomValues(b); return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(''); }
function remember(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 保存できない端末 */ } }
function recall(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
let toastT = 0;
function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms || 2800); }
function view(html) { $('app').innerHTML = html; }
function go(h) { if (location.hash === h) render(); else location.hash = h; }
function norm(s) { return String(s || '').normalize('NFKC').replace(/\.[a-z0-9]+$/i, '').replace(/[\s_\-・　]/g, '').toLowerCase(); }
const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';

// ---------- データ ----------
const epById = (id) => st.eps.find((e) => e.id === id);
const serById = (id) => st.series.find((s) => s.id === id);
const epsOf = (sid) => st.eps.filter((e) => e.sid === sid).sort((a, b) => a.no - b.no);
const P = (eid) => st.prog[eid] || {};
const isHeard = (eid) => !!P(eid).heardAt;
const isPassed = (eid) => !!P(eid).passedAt;
const hasAudio = (ep) => !!(ep.au || ep.path);   // 音声の場所は podSrc（前は podEps.path）
// 回の段階（シリーズの段階）と、本人に開いているか
const serLv = (s) => (s && s.lv) || 0;
const epLv = (ep) => serLv(serById(ep.sid));
const isLocked = (ep) => epLv(ep) > st.lv;
const lockTxt = (lv) => LV_NAME[lv] + 'になったら聞ける';
const hasTest = (ep) => !!ep && (ep.qn === 5 || (ep.qn == null && Array.isArray(ep.qs) && ep.qs.length === 5));
// その回を終えた＝問題があれば合格、無ければ聞き終わり
const isDone = (ep) => !!ep && (hasTest(ep) ? isPassed(ep.id) : isHeard(ep.id));
// 開いている＝第1回／前の回を終えた／もう聞き始めた（firestore.rules の podOpen と同じ）
function epLabel(ep) { const s = serById(ep.sid); if (s && s.nonum) return s.title; return (s ? s.title + ' ' : '') + '第' + ep.no + '回'; }
function localPos(eid) { return Number(recall('pod-pos-' + eid) || 0); }
function resumePos(ep) {
  const p = P(ep.id), lp = localPos(ep.id), far = Math.max(p.far || 0, Number(recall('pod-far-' + ep.id) || 0));
  let pos = Math.max(lp, 0) || p.pos || 0;
  if (!isHeard(ep.id)) pos = Math.min(pos, far);
  const d = ep.dur || p.dur || 0;
  if (d && pos >= d - 3) pos = 0;   // 最後まで聞いた回は最初から
  return pos;
}

async function loadAll() {
  const uid = st.user.uid;
  const [ss, es, ps] = await Promise.all([
    db.collection('podSeries').get(),
    st.mgr ? db.collection('podEps').get() : db.collection('podEps').where('pub', '==', true).get(),
    db.collection('podProg').where('uid', '==', uid).get()
  ]);
  st.series = ss.docs.map((d) => Object.assign({ id: d.id }, d.data())).sort((a, b) => (a.order || 0) - (b.order || 0) || String(a.title).localeCompare(String(b.title), 'ja'));
  st.eps = es.docs.map((d) => Object.assign({ id: d.id }, d.data()));
  st.prog = {};
  ps.docs.forEach((d) => { const x = d.data(); st.prog[x.eid] = x; });
  forgetOldPos();
  st.src = {};
  if (st.mgr) {
    (await db.collection('podSrc').get()).docs.forEach((d) => { st.src[d.id] = d.data(); });
    await migrateSrc().catch((e) => console.warn('migrate', e));
  }
  st.loaded = true;
}
// 音声を差し替えた回（podEps.repAt）：聞き終わっていない人の「続きから」は最初からにする（中身が変わるため）
//   聞き終わり・合格・テストの回数は残す（2026/12 馬越さんの指示）。端末の位置も一度だけ消す（pod-rep-{eid} に印）
function tms(x) { return !x ? 0 : x.toMillis ? x.toMillis() : x instanceof Date ? x.getTime() : typeof x === 'number' ? x : 0; }
function mdOf(x) { const d = new Date(tms(x)); return (d.getMonth() + 1) + '/' + d.getDate(); }
function forgetOldPos() {
  st.eps.forEach((e) => {
    const r = tms(e.repAt);
    if (!r || isHeard(e.id)) return;
    const p = st.prog[e.id];
    if (p && tms(p.at) && tms(p.at) < r) st.prog[e.id] = Object.assign({}, p, { pos: 0, far: 0 });
    if (recall('pod-rep-' + e.id) !== String(r)) {
      if (!p || !tms(p.at) || tms(p.at) < r) { remember('pod-pos-' + e.id, '0'); remember('pod-far-' + e.id, '0'); }
      remember('pod-rep-' + e.id, String(r));
    }
  });
}
// 前の形（音声の場所が podEps.path＝聞ける人みんなが読める）を、podSrc に移す（運ぶ人が開いた時に1回）
async function migrateSrc() {
  const L = st.eps.filter((e) => e.path);
  for (let i = 0; i < L.length; i += 200) {
    const b = db.batch();
    L.slice(i, i + 200).forEach((e) => {
      const lv = epLv(e);
      b.set(db.collection('podSrc').doc(e.id), { path: e.path, lv, at: FV.serverTimestamp() });
      b.set(db.collection('podEps').doc(e.id), { path: FV.delete(), au: true, lv }, { merge: true });
    });
    await b.commit();
    L.slice(i, i + 200).forEach((e) => { st.src[e.id] = { path: e.path, lv: epLv(e) }; delete e.path; e.au = true; e.lv = epLv(e); });
  }
}
// 音声の場所：運ぶ人は読み込み済み。会員は1回ずつ podSrc を読む（段階が足りない回は、ルールで読めない）
async function srcPath(ep) {
  if (st.src[ep.id]) return st.src[ep.id].path;
  if (ep.path) return ep.path;
  const d = await db.collection('podSrc').doc(ep.id).get();
  if (!d.exists) throw { code: 'no-audio' };
  st.src[ep.id] = d.data();
  return st.src[ep.id].path;
}

// 記録を書く（位置・一番先まで聞いた所・長さ ＋ extra）。書けたら手元の記録も直す
async function saveProg(eid, extra) {
  const ep = epById(eid);
  if (!ep || !st.user) return false;
  const p = P(eid), c = cur && cur.eid === eid ? cur : null;
  const pos = Math.floor(c ? au.currentTime : (p.pos || 0)) || 0;
  const far = Math.floor(Math.max(c ? c.far : 0, p.far || 0)) || 0;
  const dur = Math.round(ep.dur || (c && isFinite(au.duration) ? au.duration : 0) || p.dur || 0) || 0;
  const data = Object.assign({ uid: st.user.uid, eid, sid: ep.sid, pos, far, dur, at: FV.serverTimestamp() }, extra || {});
  await db.collection('podProg').doc(st.user.uid + '_' + eid).set(data, { merge: true });
  const loc = Object.assign({}, data);
  Object.keys(loc).forEach((k) => { if (loc[k] instanceof FV.constructor || (loc[k] && typeof loc[k] === 'object' && !Array.isArray(loc[k]))) loc[k] = new Date(); });
  st.prog[eid] = Object.assign({}, p, loc);
  return true;
}

// ---------- ログイン・入口 ----------
function viewLogin(msg) {
  view('<div class="hd"><h1>NAVIGATOR</h1></div><div class="hero" aria-hidden="true">pod</div>'
    + '<div class="card"><p class="muted" style="margin-top:0">NAVIGATOR と同じメールアドレスとパスワードでログインします。</p>'
    + '<label class="l">メールアドレス</label><input class="fld" id="li-mail" type="email" autocomplete="username" inputmode="email">'
    + '<label class="l">パスワード</label><input class="fld" id="li-pass" type="password" autocomplete="current-password">'
    + '<div class="err" id="li-err">' + esc(msg || '') + '</div>'
    + '<button class="btn wide" data-act="login">ログイン</button>'
    + '<p style="text-align:center;margin:14px 0 0"><button class="muted" data-act="reset" style="text-decoration:underline">パスワードを忘れた時</button></p></div>');
}
function viewGate(kind) {
  const msg = kind === 'wait'
    ? 'NAVIGATOR pod は、いまは試験中です。<br>聞けるようになったら、お知らせします。'
    : 'このアカウントでは使えません。<br>心当たりがない時は、運営に問い合わせてください。';
  view('<div class="hd"><h1>NAVIGATOR</h1></div><div class="hero" aria-hidden="true">pod</div>'
    + '<div class="card center"><p>' + msg + '</p>'
    + '<p class="muted">' + esc(st.user && st.user.email || '') + '</p>'
    + '<button class="btn sub" data-act="logout">ログアウト</button></div>');
}

auth.onAuthStateChanged(async (u) => {
  st.user = u; st.loaded = false;
  if (!u) { closePlayer(); viewLogin(); return; }
  view('<div class="center muted">読み込み中…</div>');
  try {
    st.owner = OWNERS.indexOf(u.uid) >= 0;
    const [pf, ac] = await Promise.all([db.collection('users').doc(u.uid).get(), db.collection('podAccess').doc(u.uid).get()]);
    st.prof = pf.exists ? pf.data() : null;
    if (!st.owner && (!st.prof || st.prof.status === 'disabled' || st.prof.status === 'pending')) { viewGate('off'); return; }
    if (!st.owner && !ac.exists) { viewGate('wait'); return; }
    st.mgr = st.owner || !!(ac.exists && ac.data().mgr);
    st.all = st.owner || !!(ac.exists && ac.data().all);
    // 本人の段階：受付の名簿のタイトル（アカウントと名簿の紐付け users.ckNo）。テスター・オーナーは全部
    let mem = null;
    if (st.prof && st.prof.ckNo) { try { const m = await db.collection('checkinMembers').doc(String(st.prof.ckNo)).get(); mem = m.exists ? m.data() : null; } catch (e) { console.warn('title', e); } }
    st.title = titleOf(mem); st.linked = !!(st.prof && st.prof.ckNo);
    st.lv = (st.all || st.mgr) ? 9 : rankOf(mem);   // 運ぶ人は、音声を確かめるので全部
    await loadAll();
    render();
    warmLater();
  } catch (e) {
    console.warn('load', e);
    if (e && e.code === 'permission-denied') viewGate('off');
    else view('<div class="card center"><p>読み込めませんでした（' + esc(e && (e.code || e.message)) + '）。</p><button class="btn" onclick="location.reload()">もう一度</button></div>');
  }
});

// ---------- 画面 ----------
function render() {
  if (!st.user || !st.loaded) return;
  const h = location.hash || '#/';
  let m;
  if ((m = h.match(/^#\/s\/(.+)$/))) return viewSeries(decodeURIComponent(m[1]));
  if ((m = h.match(/^#\/ep\/(.+)$/))) return viewEp(decodeURIComponent(m[1]));
  if ((m = h.match(/^#\/test\/(.+)$/))) return viewTest(decodeURIComponent(m[1]));
  if ((m = h.match(/^#\/admin\/ep\/(.+)$/)) && st.mgr) return viewAdmEp(decodeURIComponent(m[1]));
  if (h.indexOf('#/admin') === 0 && st.mgr) return viewAdmin(h.split('/')[2] || 'eps');
  return viewHome();
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

function epState(ep) {
  if (isLocked(ep)) return { tag: '<span class="tag lock">🔒 ' + LV_NAME[epLv(ep)] + '</span>', txt: lockTxt(epLv(ep)) };
  if (!hasAudio(ep)) return { tag: '<span class="tag">準備中</span>', txt: '音声の準備中です' };
  if (isPassed(ep.id)) return { tag: '<span class="tag pass">合格</span>', txt: '聞き終わり・テスト合格' };
  if (isHeard(ep.id) && !hasTest(ep)) return { tag: '<span class="tag done">聞いた</span>', txt: '聞き終わり' };
  if (isHeard(ep.id)) { const p = P(ep.id); return { tag: '<span class="tag wait">テスト待ち</span>', txt: p.tries ? '前回のテスト ' + p.score + ' / 5' : '聞き終わり。確認テストを受けられます' }; }
  const pos = resumePos(ep);
  if (pos > 0) return { tag: '<span class="tag mid">途中</span>', txt: '続きから ' + fmt(pos) + (ep.dur ? ' / ' + fmt(ep.dur) : ''), pct: ep.dur ? Math.min(100, (P(ep.id).far || pos) / ep.dur * 100) : 0 };
  return { tag: '<span class="tag new">NEW</span>', txt: ep.dur ? fmt(ep.dur) : '未再生' };
}
// 次に聞く回：最後に聞いた回が途中ならそれ。でなければ、シリーズ順で最初の「まだ終わっていない」回
function nextEp() {
  const last = epById(recall('pod-last') || '');
  if (last && hasAudio(last) && !isLocked(last) && !isHeard(last.id) && resumePos(last) > 0) return { ep: last, resume: true };
  for (const s of st.series) for (const e of epsOf(s.id)) if (hasAudio(e) && !isLocked(e) && !isDone(e)) return { ep: e, resume: resumePos(e) > 0 };
  return null;
}
function viewHome() {
  let html = '<div class="hd"><h1>NAVIGATOR <small>pod</small></h1>'
    + (st.mgr ? '<button class="ib" data-act="go" data-h="#/admin" aria-label="管理">⚙</button>' : '')
    + '<button class="ib" data-act="menu" aria-label="メニュー">⋯</button></div>';
  const nx = nextEp();
  if (nx) {
    const e = nx.ep, s = epState(e);
    html += '<div class="resume"><button class="pbtn" data-act="play" data-id="' + esc(e.id) + '" aria-label="再生">' + ICON_PLAY + '</button>'
      + '<button class="t" style="text-align:left" data-act="go" data-h="#/ep/' + encodeURIComponent(e.id) + '"><span class="muted">' + (nx.resume ? '続きから' : (isHeard(e.id) ? 'テストを受ける' : '次はこれ')) + '</span><b>' + esc(e.title) + '</b><span class="muted">' + esc(epLabel(e)) + ' ・ ' + esc(s.txt) + '</span></button></div>';
  }
  // シリーズは1行ずつ（2026/12：シリーズが増えても一覧しやすく）。押すとそのシリーズの回だけのページ（#/s/{sid}）
  const shown = shownSeries();
  if (!shown.length) html += '<div class="card center muted">まだ音声がありません。<br>準備ができたら、ここに並びます。</div>';
  const grouped = shown.some((s) => serLv(s) > 0);   // 聞ける人の段階のあるシリーズがある時だけ、だれでも／BR 以上／ルビー以上 に分ける
  let g = -1;
  shown.forEach((s) => {
    if (grouped && serLv(s) !== g) { g = serLv(s); html += '<p class="grp">' + esc(GRP_NAME[g]) + '</p>'; }
    html += serRow(s);
  });
  if (st.series.some((s) => serLv(s) > 0)) html += '<p class="muted" style="text-align:center;font-size:12px">' + esc(meLvTxt()) + '</p>';
  html += '<p class="muted" style="text-align:center;font-size:11px">' + esc(APP_VER) + '</p>';
  view(html);
}
const GRP_NAME = ['だれでも', 'BR 以上', 'ルビー以上'];
// 入口とシリーズの切り替えに出すシリーズ：回のある物だけ、段階（だれでも→BR→ルビー）ごと、その中はシリーズの順
//   （連続再生の順番は今まで通り st.series の順）
function shownSeries() {
  return st.series.filter((s) => epsOf(s.id).length).map((s, i) => ({ s, i })).sort((x, y) => serLv(x.s) - serLv(y.s) || x.i - y.i).map((x) => x.s);
}
function serStat(s) {
  const L = epsOf(s.id).filter((e) => hasAudio(e));
  return {
    n: epsOf(s.id).length,
    done: L.filter((e) => isDone(e)).length,
    fresh: L.filter((e) => !isHeard(e.id) && !(resumePos(e) > 0)).length,
    mid: L.some((e) => !isHeard(e.id) && resumePos(e) > 0),
  };
}
function serRow(s) {
  const k = serStat(s), lk = serLv(s) > st.lv;
  const tags = lk ? '<span class="tag lock">🔒 ' + esc(LV_NAME[serLv(s)]) + '</span>'
    : (k.mid ? '<span class="tag mid">途中</span>' : '') + (k.fresh ? '<span class="tag new">NEW ' + k.fresh + '</span>' : '')
      + (k.n && k.done === k.n ? '<span class="tag done">完了</span>' : '');
  return '<button class="sr' + (lk ? ' locked' : '') + '" data-act="go" data-h="#/s/' + encodeURIComponent(s.id) + '">'
    + '<span class="nm"><b>' + esc(s.title) + '</b></span>'
    + '<span class="muted cnt">' + (lk ? k.n + '回' : k.done + ' / ' + k.n) + '</span>'
    + '<span class="tg2">' + tags + '</span><span class="arw" aria-hidden="true">›</span></button>';
}
// このシリーズで次に聞く回：途中の回（最後に聞いた回を先に）→ まだ聞き終わっていない最初の回
function serNext(sid) {
  const L = epsOf(sid).filter((e) => hasAudio(e) && !isLocked(e));
  const last = epById(recall('pod-last') || '');
  if (last && last.sid === sid && L.indexOf(last) >= 0 && !isHeard(last.id) && resumePos(last) > 0) return { ep: last, resume: true };
  const m = L.find((e) => !isHeard(e.id) && resumePos(e) > 0);
  if (m) return { ep: m, resume: true };
  const f = L.find((e) => !isDone(e));
  return f ? { ep: f, resume: false } : null;
}
function epRow(e, s) {
  const x = epState(e);
  return '<button class="ep' + (cur && cur.eid === e.id ? ' now' : '') + '" data-act="go" data-h="#/ep/' + encodeURIComponent(e.id) + '">'
    + '<span class="no">' + (s.nonum ? '・' : e.no) + '</span><span class="t"><b>' + esc(e.title) + '</b><span class="st">' + esc(x.txt) + '</span>'
    + (x.pct ? '<span class="prog" style="display:block"><i style="width:' + x.pct + '%"></i></span>' : '') + '</span>' + x.tag + '</button>';
}
function viewSeries(sid) {
  const s = serById(sid);
  if (!s) { go('#/'); return; }
  const L = epsOf(sid), k = serStat(s), lk = serLv(s) > st.lv, only = recall('pod-unheard') === '1';
  let html = '<button class="back" data-act="go" data-h="#/">‹ 一覧</button>'
    + '<div class="chips" id="chips">' + shownSeries().map((x) => '<button class="chip' + (x.id === sid ? ' on' : '') + (serLv(x) > st.lv ? ' lk' : '') + '" data-act="go" data-h="#/s/' + encodeURIComponent(x.id) + '">'
      + (serLv(x) > st.lv ? '🔒 ' : '') + esc(x.title) + '</button>').join('') + '</div>'
    + '<h2 class="sh' + (lk ? ' locked' : '') + '">' + esc(s.title) + '</h2>';
  if (lk) {
    html += '<p class="rule" style="margin:0 0 18px">🔒 このシリーズは、受付の名簿のタイトルが <b>' + esc(LV_NAME[serLv(s)]) + ' 以上</b> の人が聞けます。<br><span class="muted">' + esc(meLvTxt()) + '</span></p>';
  } else {
    html += '<p class="muted" style="margin:0 0 10px">' + k.done + ' / ' + k.n + ' 回 聞いた</p><div class="bar" style="margin-bottom:16px"><i style="width:' + (k.n ? k.done / k.n * 100 : 0) + '%"></i></div>';
    const nx = serNext(sid);
    if (nx) html += '<button class="btn play wide" style="margin-bottom:20px" data-act="play" data-id="' + esc(nx.ep.id) + '">' + ICON_PLAY + (nx.resume ? ' このシリーズを続きから' : ' このシリーズの次の回を聞く') + '</button>';
    html += '<div class="flt"><span class="muted">' + L.length + '回</span><button class="tgb' + (only ? '' : ' on') + '" data-act="unheard" data-v="0">すべて</button><button class="tgb' + (only ? ' on' : '') + '" data-act="unheard" data-v="1">まだ聞いていない回だけ</button></div>';
  }
  const R = lk || !only ? L : L.filter((e) => !isDone(e));
  html += R.map((e) => epRow(e, s)).join('');
  if (!R.length) html += '<div class="card center muted" style="margin-top:12px">このシリーズは全部聞き終わりました🎉</div>';
  view(html);
  const ch = $('chips'), on = ch && ch.querySelector('.chip.on');
  if (on) ch.scrollLeft = on.offsetLeft - (ch.clientWidth - on.offsetWidth) / 2;   // 今のシリーズを帯のまん中に
}
function meLvTxt() {
  if (st.owner) return 'オーナー：すべての回を聞けます';
  if (st.all) return 'テスター：すべての回を聞けます';
  if (st.mgr) return '運ぶ人：すべての回を聞けます';
  return 'あなたのタイトル：' + (st.title || (st.linked ? 'なし' : 'なし（受付の名簿と紐付いていません）')) + '（受付の名簿のタイトルで開く回が決まります）';
}
function viewEp(eid) {
  const ep = epById(eid);
  if (!ep) { go('#/'); return; }
  const x = epState(ep), p = P(eid), heard = isHeard(eid);
  if (isLocked(ep)) {
    view('<button class="back" data-act="go" data-h="#/s/' + encodeURIComponent(ep.sid) + '">‹ ' + esc((serById(ep.sid) || {}).title || '一覧') + '</button><div class="card"><div class="muted">' + esc(epLabel(ep)) + '</div><h2 class="ttl-l">' + esc(ep.title) + '</h2>'
      + '<div class="row2">' + x.tag + '<span class="muted">' + esc(x.txt) + '</span></div>'
      + '<p class="muted" style="margin-bottom:0">この回は、受付の名簿のタイトルが ' + esc(LV_NAME[epLv(ep)]) + ' 以上の人が聞けます。<br>' + esc(meLvTxt()) + '</p></div>'
      + (st.mgr ? '<p style="text-align:center"><button class="btn sub sm" data-act="go" data-h="#/admin/ep/' + encodeURIComponent(eid) + '">⚙ この回を編集</button></p>' : ''));
    return;
  }
  let html = '<button class="back" data-act="go" data-h="#/s/' + encodeURIComponent(ep.sid) + '">‹ ' + esc((serById(ep.sid) || {}).title || '一覧') + '</button>'
    + '<div class="card"><div class="muted">' + esc(epLabel(ep)) + (ep.dur ? ' ・ ' + fmt(ep.dur) : '') + '</div>'
    + '<h2 class="ttl-l">' + esc(ep.title) + '</h2>'
    + '<div class="row2">' + x.tag + '<span class="muted">' + esc(x.txt) + '</span></div>';
  {
    if (hasAudio(ep)) {
      const pos = resumePos(ep), playing = cur && cur.eid === eid && !au.paused;
      html += '<div style="margin-top:14px" class="row2"><button class="btn play" data-act="play" data-id="' + esc(eid) + '">' + (playing ? ICON_PAUSE.replace('<svg', '<svg width="18" height="18"') + ' 一時停止' : ICON_PLAY.replace('<svg', '<svg width="18" height="18"') + (pos > 0 ? ' 続きから再生（' + fmt(pos) + '）' : ' 再生')) + '</button>'
        + (pos > 0 && heard ? '<button class="btn sub" data-act="play" data-id="' + esc(eid) + '" data-from="0">最初から</button>' : '') + '</div>';
      if (!heard) html += '<div class="rule">1回目は、早送り・速さの変更はできません（戻す・一時停止はできます）。9割聞くと「聞き終わり」になり、' + (hasTest(ep) ? '確認テストを受けられます。' : '2回目から早送りと速さの変更ができます。') + '</div>';
      else html += '<p class="muted" style="margin-bottom:0">聞き終わった回は、早送りと速さの変更ができます。</p>';
    }
    html += '</div>';
    if (hasTest(ep)) {
    html += '<div class="card"><b>確認テスト</b><p class="muted" style="margin:4px 0 10px">5問・3択。5問全部正解で合格です。何回でもやり直せます。</p>';
    if (!heard) html += '<button class="btn wide" disabled>聞き終わると受けられます</button>';
    else html += '<button class="btn wide" data-act="test" data-id="' + esc(eid) + '">' + (isPassed(eid) ? 'もう一度受ける' : (p.tries ? 'もう一度チャレンジ' : 'テストを受ける')) + '</button>';
    if (p.tries) html += '<p class="muted" style="margin:10px 0 0">受けた回数 ' + p.tries + ' 回 ・ 前回 ' + p.score + ' / 5' + (isPassed(eid) ? ' ・ 合格済み' : '') + '</p>';
    html += '</div>';
    }
  }
  if (st.mgr) html += '<p style="text-align:center"><button class="btn sub sm" data-act="go" data-h="#/admin/ep/' + encodeURIComponent(eid) + '">⚙ この回を編集</button></p>';
  view(html);
}

// ---------- 確認テスト ----------
function startTest(eid) {
  const ep = epById(eid);
  if (!ep || !hasTest(ep) || !isHeard(eid)) return;
  st.test = { eid, items: shuffle(ep.qs.map((_, i) => i)).map((qi) => ({ qi, ch: shuffle([0, 1, 2]) })), pick: {}, result: null, busy: false };
  go('#/test/' + encodeURIComponent(eid));
}
function viewTest(eid) {
  const ep = epById(eid), t = st.test;
  if (!ep || !t || t.eid !== eid) { go('#/ep/' + encodeURIComponent(eid)); return; }
  let html = '<button class="back" data-act="go" data-h="#/ep/' + encodeURIComponent(eid) + '">‹ 戻る</button>'
    + '<div class="muted">' + esc(epLabel(ep)) + '</div><h2 class="ttl-l" style="margin-bottom:18px">確認テスト ・ ' + esc(ep.title) + '</h2>';
  if (t.result) {
    const r = t.result;
    if (r.score === 5) {
      const nx = epsOf(ep.sid).find((e) => e.prev === eid);
      html += '<div class="card result"><div style="font-size:42px">🎉</div><div class="big pass">合格！</div><p>5問全部正解です。</p>'
        + (nx ? '<p>次は「' + esc(nx.title) + '」です。</p><button class="btn wide next" data-act="go" data-h="#/ep/' + encodeURIComponent(nx.id) + '">次の回へ</button>'
          : '<p class="muted">このシリーズの最後の回です。</p><button class="btn wide" data-act="go" data-h="#/">一覧へ</button>') + '</div>';
    } else {
      html += '<div class="card result"><div class="muted">結果</div><div class="big">' + r.score + ' <span style="font-size:22px">/ 5</span></div>'
        + '<p>5問全部正解で合格です。<br>問題と選択肢の順番を変えて、もう一度チャレンジできます。</p>'
        + '<button class="btn wide" data-act="test" data-id="' + esc(eid) + '">もう一度チャレンジ</button>'
        + '<p style="margin:10px 0 0"><button class="btn sub wide" data-act="play" data-id="' + esc(eid) + '" data-from="0">音声を聞き直す</button></p></div>';
    }
    view(html); return;
  }
  t.items.forEach((it, n) => {
    const q = ep.qs[it.qi];
    html += '<div class="q"><div class="qt"><span>Q' + (n + 1) + '</span>' + esc(q.q) + '</div>';
    it.ch.forEach((ci) => {
      const on = t.pick[it.qi] === ci;
      html += '<button class="ch' + (on ? ' on' : '') + '" data-act="pick" data-q="' + it.qi + '" data-c="' + ci + '"><span class="mk"></span><span>' + esc(q.c[ci]) + '</span></button>';
    });
    html += '</div>';
  });
  const all = t.items.every((it) => t.pick[it.qi] != null);
  html += '<button class="btn wide" data-act="submit" ' + (all && !t.busy ? '' : 'disabled') + '>' + (t.busy ? '採点中…' : (all ? '答えを送る' : 'すべての問題に答えてください')) + '</button>';
  view(html);
}
async function submitTest() {
  const t = st.test, ep = t && epById(t.eid);
  if (!ep || t.busy) return;
  t.busy = true; viewTest(t.eid);
  const ans = ep.qs.map((_, i) => t.pick[i]);
  const p = P(t.eid), tries = (p.tries || 0) + 1;
  // 点数は、ルールが正解と照らして合っている時だけ書ける。5点から順に書いてみて、通った点が点数
  let score = null;
  for (let s = 5; s >= 0; s--) {
    const extra = { ans, score: s, tries };
    if (s === 5 && !p.passedAt) extra.passedAt = FV.serverTimestamp();
    try { await saveProg(t.eid, extra); score = s; break; } catch (e) { if (e && e.code !== 'permission-denied') { console.warn('test', e); break; } }
  }
  t.busy = false;
  if (score === null) { toast('送れませんでした。電波の良い所でもう一度お試しください。'); viewTest(t.eid); return; }
  t.result = { score };
  viewTest(t.eid);
  window.scrollTo(0, 0);
}

// ---------- 再生 ----------
let cur = null;        // { eid, far, heard, wall, savedAt }
// 音声の渡し方（2026/12「流出は絶対にさせたくない」）：Firebase のダウンロード URL（だれでも開ける・人に渡せる）は使わず、
//   毎回ログインの証明書を付けて Storage から取り、端末の中だけの blob: の URL で流す（ルールで聞ける人・退会を確かめる）。
//   バケットの CORS（tools/deploy/setup_pod_cors.sh・オーナーが1回）が入るまでは取りに行けないので、その間だけ前の形（ダウンロード URL）
const urlCache = {};   // 音声の場所 → blob: の URL（今の回と次の回くらいだけ持つ）
let blobOff = false;   // CORS がまだで取りに行けない時は、この端末では前の形にする
const BUCKET = firebase.app().options.storageBucket;
const inflight = {};   // 取りに行っている途中の音声（先読みの途中で再生を押しても、2回取りに行かない）
function audioUrl(pth) {
  if (urlCache[pth]) return Promise.resolve(urlCache[pth]);
  if (!inflight[pth]) inflight[pth] = fetchAudio(pth).finally(() => { delete inflight[pth]; });
  return inflight[pth];
}
async function fetchAudio(pth) {
  if (!blobOff) {
    let r;
    try {
      const tok = await auth.currentUser.getIdToken();
      const base = EMU ? 'http://127.0.0.1:9199' : 'https://firebasestorage.googleapis.com';
      r = await fetch(base + '/v0/b/' + BUCKET + '/o/' + encodeURIComponent(pth) + '?alt=media', { headers: { Authorization: 'Firebase ' + tok }, cache: 'no-store' });
    } catch (e) { console.warn('audio fetch（CORS がまだ？）→ 前の形で流す', e); blobOff = true; }
    if (r) {
      if (!r.ok) throw { code: r.status === 403 ? 'storage/unauthorized' : r.status === 404 ? 'storage/object-not-found' : 'http-' + r.status };
      const u = URL.createObjectURL(await r.blob());
      urlCache[pth] = u; trimCache(pth);
      return u;
    }
  }
  return storage.ref(pth).getDownloadURL();   // 前の形（CORS が入るまで）。覚えない
}
// 開いた時の先読み（2026/12 コムギさん「常連さんが席に着く前に麺をゆで始める」）：アプリを開いたら、続きの回を1本だけ
//   裏で読み込んでおき、最初の1本もすぐ始まるようにする。
//   ・途中まで聞いた回があればその回、なければ一覧の順で、まだ聞き終わっていない最初の回（🔒・非公開の回は選ばない）
//   ・1回開いて1本だけ（約6MB）。端末の「データ節約」がオンなら読み込まない。端末の中のメモリだけ（保存しない）
//   ・CORS がまだで証明書付きで取れない時（前の形で流す時）は、すぐ始まるので読み込まない
let warmed = false;
function warmTarget() {
  const ok = (e) => e && hasAudio(e) && !isLocked(e) && e.pub !== false;
  const last = epById(recall('pod-last') || '');
  if (ok(last) && !isHeard(last.id) && resumePos(last) > 0) return last;
  for (const s of st.series) for (const e of epsOf(s.id)) if (ok(e) && !isHeard(e.id)) return e;
  return null;
}
function warmLater() {
  if (warmed) return;
  warmed = true;
  setTimeout(() => {
    const c = navigator.connection;
    if (blobOff || cur || (c && c.saveData)) return;
    const ep = warmTarget();
    if (ep) srcPath(ep).then((pth) => audioUrl(pth)).catch((e) => console.warn('warm', e));
  }, 2000);
}
// 持っておく音声は、今流している物と、最近の2つだけ（1本 6MB ほど）
const cacheOrder = [];
function trimCache(pth) {
  cacheOrder.push(pth);
  while (cacheOrder.length > 3) {
    const i = cacheOrder.findIndex((x) => urlCache[x] !== au.src);   // 流している物は消さない
    if (i < 0) break;
    const old = cacheOrder.splice(i, 1)[0];
    URL.revokeObjectURL(urlCache[old]); delete urlCache[old];
  }
}
async function playEp(eid, from) {
  const ep = epById(eid);
  if (!ep || !hasAudio(ep)) return;
  if (isLocked(ep)) { toast(lockTxt(epLv(ep))); return; }
  if (cur && cur.eid === eid && from == null) { if (au.paused) au.play().catch(() => {}); else au.pause(); return; }
  if (cur && cur.eid !== eid) flush();
  const p = P(eid);
  cur = { eid, far: Math.max(p.far || 0, Number(recall('pod-far-' + eid) || 0)), heard: isHeard(eid), wall: performance.now(), savedAt: Date.now() };
  remember('pod-last', eid);
  $('pl-ttl').textContent = epLabel(ep) + ' ・ ' + ep.title;
  $('player').hidden = false;
  try {
    const pth = await srcPath(ep);
    if (!urlCache[pth] && !blobOff) toast('読み込み中…');
    const url = await audioUrl(pth);
    if (!cur || cur.eid !== eid) return;
    au.src = url;
    au.playbackRate = cur.heard ? (Number(recall('pod-rate')) || 1) : 1;
    au.defaultPlaybackRate = au.playbackRate;
    const pos = from != null ? Number(from) : resumePos(ep);
    if (pos > 0) {
      const seek = () => { au.currentTime = pos; };
      if (au.readyState >= 1) seek(); else au.addEventListener('loadedmetadata', seek, { once: true });
    }
    await au.play();
    prefetchNext(ep);
  } catch (e) { console.warn('play', e); toast('再生できませんでした（' + ((e && (e.code || e.name)) || '不明') + '）。'); }
  setMediaSession(ep);
  updatePlayer();
  render();
}
// 連続再生：聞き終わったら、一覧の順（シリーズの順→回の順）で次の公開中の回へ。既定は ON（端末ごとに覚える）
const autoOn = () => recall('pod-auto') !== '0';
function nextInList(ep) {
  const L = [];
  st.series.forEach((s) => epsOf(s.id).forEach((e) => { if (hasAudio(e) && e.pub !== false && !isLocked(e)) L.push(e); }));
  const i = L.findIndex((e) => e.id === ep.id);
  return i >= 0 ? L[i + 1] || null : null;
}
// 画面を消している間に次へ移れるよう、次の回の音声を先に取っておく（取りに行く間に止められないように）
function prefetchNext(ep) {
  const nx = autoOn() && nextInList(ep);
  if (nx && !blobOff) srcPath(nx).then((pth) => audioUrl(pth)).catch(() => {});
}
function playNextAuto() {
  if (!cur || !autoOn()) return false;
  const nx = nextInList(epById(cur.eid));
  if (!nx) return false;
  toast('次の回：' + nx.title);
  playEp(nx.id);
  return true;
}
function flush() {
  if (!cur) return;
  remember('pod-pos-' + cur.eid, String(Math.floor(au.currentTime || 0)));
  remember('pod-far-' + cur.eid, String(Math.floor(cur.far || 0)));
  saveProg(cur.eid).catch(() => {});
  cur.savedAt = Date.now();
}
function closePlayer() {
  if (cur) flush();
  au.pause(); au.removeAttribute('src'); try { au.load(); } catch (e) { /* なし */ }
  cur = null; $('player').hidden = true;
}
function epDur() { const ep = cur && epById(cur.eid); return (ep && ep.dur) || (isFinite(au.duration) ? au.duration : 0); }
async function checkHeard() {
  if (!cur || cur.heard || cur.marking) return;
  const d = epDur();
  if (!d || cur.far < d * HEARD_RATIO) return;
  cur.marking = true;
  const eid = cur.eid;
  try {
    await saveProg(eid, { heardAt: FV.serverTimestamp() });
    if (cur && cur.eid === eid) cur.heard = true;
    const ep = epById(eid);
    toast(hasTest(ep) ? '聞き終わりました。確認テストを受けられます' : '聞き終わりました', 4000);
    updatePlayer(); setMediaSession(epById(eid)); render();
  } catch (e) { console.warn('heard', e); }
  if (cur) cur.marking = false;
}
// 1回目は、一番先まで聞いた所（far）より先へ動かせない
au.addEventListener('seeking', () => {
  if (!cur || cur.heard) return;
  if (au.currentTime > cur.far + 1.5) { au.currentTime = cur.far; toast('1回目は早送りできません'); }
});
au.addEventListener('ratechange', () => {
  if (cur && !cur.heard && au.playbackRate !== 1) { au.playbackRate = 1; au.defaultPlaybackRate = 1; }
});
au.addEventListener('timeupdate', () => {
  if (!cur) return;
  const t = au.currentTime, now = performance.now();
  if (!cur.heard && !au.seeking) {
    // ふつうに再生して進める量（経った時間＋余裕）より先へ飛んでいたら戻す（シークの印が出ない飛び方への備え）
    const room = Math.max(3, (now - cur.wall) / 1000 * 1.1 + 2);
    if (t > cur.far + room) au.currentTime = cur.far;
    else if (t > cur.far) cur.far = t;
  } else if (t > cur.far) cur.far = t;
  cur.wall = now;
  updatePlayer();
  if (Math.floor(t) % 5 === 0) { remember('pod-pos-' + cur.eid, String(Math.floor(t))); remember('pod-far-' + cur.eid, String(Math.floor(cur.far))); }
  if (!au.paused && Date.now() - cur.savedAt > SAVE_EVERY) flush();
  checkHeard();
});
au.addEventListener('play', () => { if (cur) cur.wall = performance.now(); updatePlayer(); refreshPlayButtons(); });
au.addEventListener('pause', () => { flush(); updatePlayer(); refreshPlayButtons(); });
au.addEventListener('ended', () => { if (cur) { const d = epDur(); if (d) cur.far = Math.max(cur.far, d); } checkHeard(); flush(); if (playNextAuto()) return; updatePlayer(); render(); });
au.addEventListener('loadedmetadata', updatePlayer);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
window.addEventListener('pagehide', flush);

function refreshPlayButtons() { const h = location.hash; if (h.indexOf('#/ep/') === 0 || h === '' || h === '#/') render(); }
function updatePlayer() {
  if (!cur) return;
  $('pl-toggle').innerHTML = au.paused ? ICON_PLAY : ICON_PAUSE;
  $('pl-toggle').setAttribute('aria-label', au.paused ? '再生' : '一時停止');
  const d = epDur();
  if (document.activeElement !== $('seek')) $('seek').value = d ? Math.round(au.currentTime / d * 1000) : 0;
  $('farmark').style.width = cur.heard ? '0' : (d ? Math.min(100, cur.far / d * 100) : 0) + '%';
  $('pl-time').textContent = fmt(au.currentTime) + ' / ' + fmt(d);
  $('pl-rate').textContent = (au.playbackRate || 1) + 'x';
  $('pl-rate').disabled = !cur.heard;
  $('pl-auto').textContent = '連続再生 ' + (autoOn() ? 'ON' : 'OFF');
  $('pl-auto').classList.toggle('on', autoOn());
  $('pl-note').textContent = cur.heard ? '' : '1回目：早送り・速さの変更はできません（' + Math.round(HEARD_RATIO * 100) + '%で聞き終わり）';
}
function setMediaSession(ep) {
  if (!('mediaSession' in navigator) || !ep) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: ep.title, artist: 'NAVIGATOR pod', album: epLabel(ep),
      artwork: [{ src: 'icon-192.png?v=2', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png?v=2', sizes: '512x512', type: 'image/png' }] });
    const set = (k, f) => { try { navigator.mediaSession.setActionHandler(k, f); } catch (e) { /* 対応していない操作 */ } };
    const heard = () => cur && cur.heard;
    set('play', () => au.play());
    set('pause', () => au.pause());
    set('seekbackward', (d) => { au.currentTime = Math.max(0, au.currentTime - ((d && d.seekOffset) || 15)); });
    set('seekforward', heard() ? (d) => { au.currentTime = Math.min(au.duration || 1e9, au.currentTime + ((d && d.seekOffset) || 15)); } : null);
    set('seekto', (d) => { if (!d || d.seekTime == null) return; au.currentTime = heard() ? d.seekTime : Math.min(d.seekTime, cur ? cur.far : 0); });
    set('nexttrack', null); set('previoustrack', null);
  } catch (e) { /* ロック画面の操作を出せない端末 */ }
}
$('seek').addEventListener('change', () => {
  if (!cur) return;
  const d = epDur(); if (!d) return;
  let t = Number($('seek').value) / 1000 * d;
  if (!cur.heard && t > cur.far) { t = cur.far; toast('1回目は早送りできません'); }
  au.currentTime = t;
  $('seek').blur();
});
function toggleRates(open) {
  const m = $('pl-rates');
  if (open === undefined) open = m.hidden;
  if (open && !(cur && cur.heard)) { toast('速さは、聞き終わった回から変えられます'); return; }
  if (open) m.innerHTML = RATES.map((r) => '<button data-act="setrate" data-r="' + r + '" class="' + (r === au.playbackRate ? 'on' : '') + '">' + r + 'x</button>').join('');
  m.hidden = !open;
}

// ---------- 管理（運ぶ人） ----------
// 回の ID（eid）は作った時に決まり、番号・シリーズ・タイトルを変えても変わらない（聞いた記録がずれないように）
const nm = (s) => String(s == null ? '' : s).normalize('NFKC').replace(/\s+/g, ' ').trim();   // 合わせる時の形（全角・半角をそろえる）
const tx = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();                      // 残す時の形（入れた字のまま）
function newId(p) { return p + Date.now().toString(36) + rnd(3); }
// シリーズを名前で探す（今の名前か、前の名前・ファイル名のシリーズ名＝alias）
function serByName(name) {
  const n = nm(name);
  return n ? st.series.find((s) => nm(s.title) === n || (s.alias || []).some((a) => nm(a) === n)) : null;
}
function epAt(sid, no) { return st.eps.find((e) => e.sid === sid && e.no === no); }
function epByTitle(sid, title) { const t = nm(title); return t ? st.eps.find((e) => e.sid === sid && nm(e.title) === t) : null; }
// ファイル名からシリーズ・回・タイトル（例：伝え方01_何を言うかより誰が言うか.m4a）
function parseName(fname) {
  // 数字だけ半角にそろえる（タイトルの全角かっこ等はそのまま残す）
  const base = tx(String(fname || '').normalize('NFC').replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xFEE0))).replace(/\.[a-z0-9]+$/i, '');
  // 形1（2026/12〜）：番号_シリーズ_タイトル（例：04_BR_SFの重要性_商売人の自覚）。番号は全体の通し番号＝並び順に使う
  //   タイトルの中の「_」は空白にする。回の番号は、シリーズの中で数え直す（numberRows）
  const m1 = base.match(/^(\d{1,3})\s*[_＿]\s*([^_＿]+?)\s*[_＿]\s*(.+)$/);
  if (m1) return { ser: tx(m1[2]), gno: parseInt(m1[1], 10), no: 0, title: tx(m1[3].replace(/\s*[_＿]\s*/g, ' ')) };
  // 形3（2027/1〜）：シリーズ_タイトル（番号なし。例：製品_アールスクエア）。同じタイトルの回があれば差し替え、無ければシリーズの最後に足す
  //   最初の区切りまでに数字が無い時だけ（「伝え方01_…」は形2）。タイトルの中の「_」は空白にする
  const m3 = base.match(/^([^_＿0-9]+?)\s*[_＿]\s*(.+)$/);
  if (m3) return { ser: tx(m3[1]), no: 0, auto: true, title: tx(m3[2].replace(/\s*[_＿]\s*/g, ' ')) };
  // 形2（前から）：シリーズ番号_タイトル（例：伝え方01_何を言うかより誰が言うか）
  const m = base.match(/^(.+?)\s*(\d{1,3})\s*[_＿\-－ー・.．。 　]+\s*(.+)$/);
  return m ? { ser: tx(m[1]), no: parseInt(m[2], 10), title: tx(m[3]) } : { ser: '', no: 0, title: base };
}
// 形1の回の番号：シリーズごとに通し番号の順に並べ、もうある回（同じタイトル）はその番号のまま、新しい回はシリーズの最後に続ける
function numberRows(rows) {
  const by = {};
  rows.filter((r) => r.gno != null).forEach((r) => { (by[nm(r.ser)] = by[nm(r.ser)] || []).push(r); });
  Object.keys(by).forEach((k) => {
    const L = by[k].sort((a, b) => a.gno - b.gno), sr = serByName(L[0].ser);
    let top = sr ? epsOf(sr.id).reduce((m, e) => Math.max(m, e.no), 0) : 0;
    L.forEach((r) => { const ex = sr && epByTitle(sr.id, r.title); r.no = ex ? ex.no : ++top; });
  });
  // 番号の無い行（形3・番号を入れていない行）：同じタイトルの回があればその番号、無ければシリーズの最後に続ける
  const auto = rows.filter((r) => r.gno == null && (r.auto || !(r.no > 0)) && nm(r.ser) && nm(r.title) && !r.done);
  const tops = {};
  auto.forEach((r) => {
    const k = nm(r.ser), sr = serByName(r.ser);
    if (tops[k] == null) {
      tops[k] = Math.max(sr ? epsOf(sr.id).reduce((m, e) => Math.max(m, e.no), 0) : 0,
        ...rows.filter((x) => !auto.includes(x) && nm(x.ser) === k).map((x) => x.no || 0));
    }
    const ex = sr && epByTitle(sr.id, r.title);
    r.auto = true;
    r.no = ex ? ex.no : ++tops[k];
  });
  return rows;
}
// シリーズの名前から、聞ける段階の見当（新しいシリーズを作る時だけ。あとで変えられる）：ルビー→ルビー以上・BR→BR以上
function guessLv(name) {
  const n = String(name || '').normalize('NFKC').toUpperCase();
  return /ルビー|RUBY/.test(n) ? 2 : /(^|[^A-Z])BR([^A-Z]|$)/.test(n) ? 1 : 0;
}
async function ensureSeries(name) {
  const hit = serByName(name);
  if (hit) return hit;
  const s = { id: newId('s'), title: tx(name), alias: [tx(name)], order: st.series.reduce((m, x) => Math.max(m, x.order || 0), 0) + 1, lv: guessLv(name) };
  await db.collection('podSeries').doc(s.id).set({ title: s.title, alias: s.alias, order: s.order, lv: s.lv, at: FV.serverTimestamp() });
  st.series.push(s);
  return s;
}
// シリーズの中の「前の回」のつながりを、番号の順に付け直す
async function relink(sids) {
  const b = db.batch(); let n = 0;
  sids.forEach((sid) => {
    epsOf(sid).forEach((e, i, L) => {
      const prev = i ? L[i - 1].id : '';
      if (e.prev !== prev) { e.prev = prev; b.set(db.collection('podEps').doc(e.id), { prev }, { merge: true }); n++; }
    });
  });
  if (n) await b.commit();
}

function viewAdmin(tab) {
  const tabs = [['eps', '回'], ['people', '聞ける人'], ['rec', '記録']];
  const html = '<button class="back" data-act="go" data-h="#/">‹ 一覧</button><div class="hd"><h1>管理</h1></div>'
    + '<div class="tabs">' + tabs.map((t) => '<button data-act="go" data-h="#/admin/' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div><div id="adm"></div>';
  view(html);
  if (tab === 'people') return admPeople();
  if (tab === 'rec') return admRec();
  return admEps();
}
function admEps() {
  const A = st.adm, U = A.up;
  let html = '<div class="card"><b>音声を入れる</b>'
    + '<p class="muted" style="margin:4px 0 8px">m4a を何本でも選べます。ファイル名（例：<b>04_BR_SFの重要性_商売人の自覚.m4a</b> や <b>伝え方01_何を言うかより誰が言うか.m4a</b>）から、シリーズ・回・タイトルを読み取ります。入れる前に直せます。<br>先頭の通し番号の順に、シリーズの中で第1回から並べます。同じシリーズに同じタイトルの回がもうあれば、音声を差し替えます（聞いた記録は残ります）。番号の無いファイル名（例：<b>製品_アールスクエア.m4a</b>）も入れられます。番号だけ同じ回は、差し替えるか選べます。<br>新しいシリーズは、名前に「BR」があれば BR 以上、「ルビー」があればルビー以上の人だけが聞ける形で作ります。</p>'
    + '<input type="file" id="aufiles" accept="audio/*,.m4a,.mp3" multiple ' + (U && U.busy ? 'disabled' : '') + '>';
  if (U && U.rows.length) {
    const info = U.rows.map(upInfo), ok = info.filter((x, i) => !x.err && !U.rows[i].done).length;
    html += '<datalist id="serlist">' + st.series.map((s) => '<option value="' + esc(s.title) + '">').join('') + '</datalist>'
      + '<div style="margin-top:8px">'
      + U.rows.map((r, i) => {
        // 1本ずつ縦に：ファイル名と状態 → シリーズ・回 → タイトル（スマホの幅に収める）
        const x = info[i], dis = U.busy || r.done ? 'disabled' : '';
        return '<div class="uprow"><div class="row2" style="gap:8px"><span class="muted" style="flex:1;word-break:break-all;font-size:12px">' + esc(r.file.name) + '</span>'
          + '<span style="font-size:12px;white-space:nowrap" data-st="' + i + '">' + (r.st ? esc(r.st) : (x.err ? '<span style="color:var(--ng)">' + esc(x.err) + '</span>' : (x.ex ? '<span class="tag heard">差し替え</span>' : '<span class="tag new">新しい回</span>'))) + '</span></div>'
          + (!x.err && !x.ex && r.auto && !r.done ? '<div class="muted" style="font-size:12px;margin-top:4px">ファイル名に番号が無いので、シリーズの最後（第' + r.no + '回）に足します。今ある回を差し替えたい時は、タイトルを今の回と同じ字にしてください</div>' : '')
          + (x.ex && !x.clash && !r.done ? '<div class="muted" style="font-size:12px;margin-top:4px">「' + esc(x.ex.title) + '」の音声を入れ替えます。聞いた記録・問題・公開はそのまま残ります</div>' : '')
          + (x.clash && !r.done ? '<div class="clash"><b>⚠ 第' + x.clash.no + '回「' + esc(x.clash.title) + '」と番号が同じです。</b>タイトルがちがうので、どちらか選んでください。'
            + '<div class="row2" style="gap:6px;margin-top:6px"><button class="btn sm' + (r.pick === 'rep' ? '' : ' sub') + '" data-act="uppick" data-v="rep" data-i="' + i + '" ' + dis + '>この回を差し替える（タイトルも変わる）</button>'
            + '<button class="btn sm' + (r.pick === 'new' ? '' : ' sub') + '" data-act="uppick" data-v="new" data-i="' + i + '" ' + dis + '>新しい回として最後に足す</button></div></div>' : '')
          + (x.newSer && nm(r.ser) && !r.done ? '<div class="muted" style="font-size:12px;margin-top:4px">新しいシリーズ「' + esc(tx(r.ser)) + '」を作ります（聞ける人：' + (guessLv(r.ser) ? esc(LV_NAME[guessLv(r.ser)]) + ' 以上' : 'だれでも') + '。あとで変えられます）</div>' : '')
          + '<div class="row2" style="gap:6px;margin-top:6px"><input class="fld" style="margin:0;padding:7px;flex:1;min-width:0" list="serlist" data-up="ser" data-i="' + i + '" value="' + esc(r.ser) + '" placeholder="シリーズ" aria-label="シリーズ" ' + dis + '>'
          + '<span class="muted">第</span><input class="fld" style="margin:0;padding:7px;width:58px" type="number" min="1" data-up="no" data-i="' + i + '" value="' + (r.no || '') + '" aria-label="回" ' + dis + '><span class="muted">回</span></div>'
          + '<input class="fld" style="margin:6px 0 0;padding:7px" data-up="title" data-i="' + i + '" value="' + esc(r.title) + '" placeholder="タイトル" aria-label="タイトル" ' + dis + '></div>';
      }).join('') + '</div>'
      + '<label class="row2" style="margin:10px 0"><input type="checkbox" id="up-pub" ' + (U.pub ? 'checked' : '') + ' ' + (U.busy ? 'disabled' : '') + '> 入れた回をすぐ公開する<span class="muted">（外すと非公開で入れます。あとで回ごとに公開できます）</span></label>'
      + (U.busy ? '<p class="muted">アップロード中 ' + U.done + ' / ' + U.total + ' 本。この画面を開いたままにしてください。</p>' : '')
      + '<div class="row2"><button class="btn" data-act="upgo" ' + (U.busy || !ok ? 'disabled' : '') + '>' + (U.busy ? 'アップロード中…' : (ok ? ok + '本を入れる' : '入れられる行がありません')) + '</button>'
      + '<button class="btn sub" data-act="upclear" ' + (U.busy ? 'disabled' : '') + '>閉じる</button></div>';
  }
  html += '</div>';
  if (!st.series.length) html += '<div class="card muted">まだシリーズがありません。上で音声を入れると、ファイル名からシリーズと回ができます。</div>';
  st.series.forEach((s, si) => {
    const L = epsOf(s.id), R = A.reord && A.reord.sid === s.id ? A.reord : null;
    html += '<div class="card"><div class="row2"><b style="font-size:16px">' + esc(s.title) + '</b><span class="muted">' + L.length + '回</span><span style="flex:1"></span>'
      + '<button class="btn sub sm" data-act="sup" data-id="' + esc(s.id) + '" ' + (si ? '' : 'disabled') + ' aria-label="シリーズを上へ">↑</button>'
      + '<button class="btn sub sm" data-act="sdown" data-id="' + esc(s.id) + '" ' + (si < st.series.length - 1 ? '' : 'disabled') + ' aria-label="シリーズを下へ">↓</button>'
      + '<button class="btn sub sm" data-act="sren" data-id="' + esc(s.id) + '">名前</button>'
      + (L.length ? '<button class="btn sub sm" data-act="reord" data-id="' + esc(s.id) + '">並べ替え</button>' : '<button class="btn ng sm" data-act="sdel" data-id="' + esc(s.id) + '">削除</button>') + '</div>'
      + '<div class="row2" style="gap:8px;margin-top:8px"><span class="muted">聞ける人</span><select class="fld" style="margin:0;padding:6px;width:auto" data-act="slv" data-id="' + esc(s.id) + '">'
      + LV_NAME.map((n, k) => '<option value="' + k + '"' + (serLv(s) === k ? ' selected' : '') + '>' + (k ? n + ' 以上' : 'BM（だれでも）') + '</option>').join('') + '</select>'
      + '<span style="flex:1"></span><span class="muted">番号を出す</span><button class="sw' + (s.nonum ? '' : ' on') + '" data-act="snum" data-id="' + esc(s.id) + '" aria-label="番号を出す"></button></div>';
    if (R) {
      html += '<p class="muted" style="margin:8px 0">↑↓で回の順番を変えて「保存」。番号は1から振り直します。</p><table class="t">'
        + R.ids.map((id, i) => { const e = epById(id); return '<tr><td style="width:40px">' + (i + 1) + '</td><td>' + esc(e.title) + (e.pub ? ' <span class="tag ok">公開</span>' : '') + '</td>'
          + '<td style="white-space:nowrap;text-align:right"><button class="btn sub sm" data-act="rup" data-i="' + i + '" ' + (i ? '' : 'disabled') + '>↑</button> <button class="btn sub sm" data-act="rdown" data-i="' + i + '" ' + (i < R.ids.length - 1 ? '' : 'disabled') + '>↓</button></td></tr>'; }).join('')
        + '</table><div class="row2" style="margin-top:10px"><button class="btn sm" data-act="rsave">保存</button><button class="btn sub sm" data-act="rcancel">やめる</button></div>';
    } else if (L.length) {
      html += '<table class="t" style="margin-top:6px"><tr><th>回</th><th>タイトル</th><th>音声</th><th>公開</th></tr>'
        + L.map((e) => '<tr><td>' + e.no + '</td><td><button style="text-align:left;color:var(--acc);font-weight:700" data-act="go" data-h="#/admin/ep/' + encodeURIComponent(e.id) + '">' + esc(e.title) + '</button><br><span class="muted">' + (hasTest(e) ? '問題あり（5問）' : '問題なし') + '</span></td>'
          + '<td>' + (hasAudio(e) ? '✓ ' + fmt(e.dur) + (tms(e.repAt) ? '<br><span class="muted" style="font-size:11px">' + mdOf(e.repAt) + ' 差し替え</span>' : '') : '<span class="muted">なし</span>') + '</td>'
          + '<td><button class="sw' + (e.pub ? ' on' : '') + '" data-act="pub" data-id="' + esc(e.id) + '" aria-label="公開" ' + (hasAudio(e) ? '' : 'disabled') + '></button></td></tr>').join('')
        + '</table>';
    }
    html += '</div>';
  });
  html += '<details class="card"><summary><b>問題のCSVをまとめて入れる（なくても使えます）</b></summary>'
    + '<p class="muted" style="margin:8px 0">問題は、回を押して1回ずつ作れます。まとめて入れたい時だけ CSV を使います。<br>列：シリーズ、回、完成名、問題番号、問題、選択肢1、選択肢2、選択肢3、正解の番号（1〜3）。「シリーズ＋回」で、音声を入れた回に合わせます（タイトルは変えません）。</p>'
    + '<input type="file" id="csv" accept=".csv,text/csv">'
    + (A.csv ? '<pre class="log">' + esc(A.csv.log) + '</pre>' + (A.csv.ok ? '<button class="btn wide" data-act="csvgo">合う回（' + A.csv.hit.length + '回）に入れる</button>' : '') : '')
    + '</details>';
  $('adm').innerHTML = html;
  if (A.csv) $('adm').querySelector('details').open = true;
}
function upInfo(r) {
  const U = st.adm.up;
  if (!nm(r.ser) || !(r.no > 0) || !nm(r.title)) return { err: 'シリーズ・回・タイトルを入れてください' };
  const same = U.rows.filter((x) => !x.done && nm(x.ser) === nm(r.ser) && x.no === r.no);
  if (!r.done && same.length > 1) return { err: '同じシリーズ・回が2つあります' };
  const s = serByName(r.ser);
  // 上書きするのは、同じシリーズに同じタイトルの回がある時だけ。番号だけ同じ別の回は、差し替えるか新しい回にするかを選ぶ
  const ex = s ? epByTitle(s.id, r.title) : null, clash = s && !ex ? epAt(s.id, r.no) : null;
  if (clash && r.pick === 'rep') return { ex: clash, clash, newSer: false };
  if (clash && r.pick !== 'new') return { err: '番号が同じ回があります', clash, newSer: false };
  return { ex, clash, newSer: !s };
}
function onAuFiles(files) {
  const pubPref = recall('pod-pub');
  st.adm.up = { rows: numberRows(Array.from(files).map((file) => Object.assign({ file }, parseName(file.name)))), pub: pubPref == null ? true : pubPref === '1', busy: false, done: 0, total: 0 };
  admEps();
}
async function upGo() {
  const U = st.adm.up;
  if (!U || U.busy) return;
  U.pub = !!($('up-pub') && $('up-pub').checked);
  const todo = U.rows.filter((r) => !r.done && !upInfo(r).err);
  if (!todo.length) { toast('入れられる行がありません（シリーズ・回・タイトルを確かめてください）'); return; }
  U.busy = true; U.done = 0; U.total = todo.length; remember('pod-pub', U.pub ? '1' : '0');
  const touched = new Set(); let n = 0;
  admEps();
  for (const r of todo) {
    r.st = 'アップロード中…'; admEps();
    try {
      const s = await ensureSeries(r.ser), title = tx(r.title);
      // 同じタイトルの回があれば差し替え（並べ替えで番号が変わっていても）。番号だけ同じ回は、選んだ時だけ差し替え
      let ep = epByTitle(s.id, title) || (r.pick === 'rep' ? epAt(s.id, r.no) : null);
      if (!ep) {
        const no = epAt(s.id, r.no) ? epsOf(s.id).reduce((m, e) => Math.max(m, e.no), 0) + 1 : r.no;   // 番号がふさがっていれば最後に足す
        r.no = no;
        ep = { id: newId('e'), sid: s.id, no, title, prev: '', au: false, lv: serLv(s), dur: 0, pub: false, qs: [], qn: 0 };
        await db.collection('podEps').doc(ep.id).set({ sid: ep.sid, no: ep.no, title, prev: '', au: false, lv: ep.lv, dur: 0, pub: false, qs: [], qn: 0, at: FV.serverTimestamp() });
        st.eps.push(ep);
      } else if (ep.title !== title) {
        await db.collection('podEps').doc(ep.id).set({ title }, { merge: true }); ep.title = title;
      }
      touched.add(s.id);
      await uploadAudio(ep.id, r.file, (p) => { r.st = 'アップロード中 ' + p; const c = document.querySelector('[data-st="' + U.rows.indexOf(r) + '"]'); if (c) c.textContent = r.st; }, U.pub ? true : undefined);
      r.done = true; r.st = '✓ 入れました'; n++;
    } catch (e) { console.warn('up', e); r.st = '✕ 入れられませんでした（' + (e.code || e.message) + '）'; }
    U.done++;
    admEps();
  }
  try { await relink([...touched]); } catch (e) { console.warn('relink', e); }
  U.busy = false;
  toast(n + '本 入れました' + (n < todo.length ? '（' + (todo.length - n) + '本は入れられませんでした。もう一度押すと、その分だけやり直します）' : ''), 5000);
  admEps();
}
function audioDur(file) {
  return new Promise((res) => {
    const a = new Audio(), u = URL.createObjectURL(file);
    let fin = false;
    const done = (d) => { if (fin) return; fin = true; URL.revokeObjectURL(u); res(d); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(isFinite(a.duration) ? Math.round(a.duration) : 0);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 15000);
    a.src = u;
  });
}
// 音声を入れる（pub を渡した時だけ公開の設定も変える）
async function uploadAudio(eid, file, onSt, pub) {
  const ep = epById(eid);
  if (!ep) throw new Error('回が見つかりません');
  const ext = (file.name.match(/\.(m4a|mp3|aac|mp4)$/i) || ['', 'm4a'])[1].toLowerCase();
  const type = /^audio\//.test(file.type) ? file.type : (ext === 'mp3' ? 'audio/mpeg' : 'audio/mp4');
  const path = 'pod/' + eid + '-' + rnd(8) + '.' + ext;
  const dur = await audioDur(file);
  await new Promise((res, rej) => {
    const task = storage.ref(path).put(file, { contentType: type, cacheControl: 'private, max-age=31536000' });
    task.on('state_changed', (s) => onSt && onSt(Math.round(s.bytesTransferred / s.totalBytes * 100) + '%'), rej, res);
  });
  const old = (st.src[eid] && st.src[eid].path) || ep.path, lv = epLv(ep);
  const data = { au: true, lv, path: FV.delete(), dur, file: file.name.slice(0, 120), at: FV.serverTimestamp() };
  if (pub !== undefined) data.pub = !!pub;
  const replaced = !!old || !!ep.au;
  if (replaced) data.repAt = FV.serverTimestamp();   // 差し替えた日（聞き終わっていない人の続きの位置を最初にする・管理画面に出す）
  // 音声の場所は podSrc（段階が足りる人だけ読める）。回（podEps）には「音声あり」だけ
  const b = db.batch();
  b.set(db.collection('podSrc').doc(eid), { path, lv, at: FV.serverTimestamp() });
  b.set(db.collection('podEps').doc(eid), data, { merge: true });
  await b.commit();
  st.src[eid] = { path, lv }; delete ep.path;
  Object.assign(ep, { au: true, lv, dur }, pub !== undefined ? { pub: !!pub } : {}, replaced ? { repAt: new Date() } : {});
  if (old && old !== path) storage.ref(old).delete().catch(() => {});
}
async function togglePub(eid) {
  const ep = epById(eid);
  if (!ep || !hasAudio(ep)) return;
  const v = !ep.pub;
  try { await db.collection('podEps').doc(eid).set({ pub: v }, { merge: true }); ep.pub = v; rerenderAdm(); }
  catch (e) { toast('変えられませんでした（' + (e.code || e.message) + '）'); }
}
function rerenderAdm() { if (/^#\/admin\/ep\//.test(location.hash)) render(); else admEps(); }
// シリーズ
async function moveSeries(sid, d) {
  const i = st.series.findIndex((s) => s.id === sid), j = i + d;
  if (i < 0 || j < 0 || j >= st.series.length) return;
  const L = st.series.slice(); [L[i], L[j]] = [L[j], L[i]];
  const b = db.batch();
  L.forEach((s, k) => { if (s.order !== k + 1) { s.order = k + 1; b.set(db.collection('podSeries').doc(s.id), { order: k + 1 }, { merge: true }); } });
  try { await b.commit(); st.series = L; admEps(); } catch (e) { toast('変えられませんでした（' + (e.code || e.message) + '）'); }
}
async function renameSeries(sid) {
  const s = serById(sid);
  const v = tx(prompt('シリーズの名前', s.title) || '');
  if (!v || v === s.title) return;
  const other = serByName(v);
  if (other && other.id !== sid) { toast('「' + v + '」はほかのシリーズで使っています'); return; }
  // 前の名前は別名として覚える（あとから届くファイル名・CSV の「" + 前の名前 + "」で合わせられるように）
  const alias = Array.from(new Set([].concat(s.alias || [], [s.title]).map(tx).filter(Boolean)));
  try { await db.collection('podSeries').doc(sid).set({ title: v, alias }, { merge: true }); Object.assign(s, { title: v, alias }); admEps(); }
  catch (e) { toast('変えられませんでした（' + (e.code || e.message) + '）'); }
}
async function deleteSeries(sid) {
  const s = serById(sid);
  if (!s || epsOf(sid).length) return;
  if (!confirm('シリーズ「' + s.title + '」を削除しますか？')) return;
  try { await db.collection('podSeries').doc(sid).delete(); st.series = st.series.filter((x) => x.id !== sid); admEps(); }
  catch (e) { toast('削除できませんでした（' + (e.code || e.message) + '）'); }
}
// シリーズの段階（だれが聞けるか）。回（podEps.lv）と音声の場所（podSrc.lv）もそろえる
async function setSeriesLv(sid, lv) {
  const s = serById(sid);
  if (!s || serLv(s) === lv) return;
  if (!confirm('「' + s.title + '」を ' + (lv ? LV_NAME[lv] + ' 以上の人だけ' : 'だれでも（BM）') + '聞けるようにしますか？')) { admEps(); return; }
  try {
    const b = db.batch();
    b.set(db.collection('podSeries').doc(sid), { lv }, { merge: true });
    epsOf(sid).forEach((e) => {
      b.set(db.collection('podEps').doc(e.id), { lv }, { merge: true });
      if (st.src[e.id]) b.set(db.collection('podSrc').doc(e.id), { lv }, { merge: true });
    });
    await b.commit();
    s.lv = lv; epsOf(sid).forEach((e) => { e.lv = lv; if (st.src[e.id]) st.src[e.id].lv = lv; });
    toast('「' + s.title + '」：' + (lv ? LV_NAME[lv] + ' 以上' : 'だれでも') + '聞けます'); admEps();
  } catch (e) { toast('変えられませんでした（' + (e.code || e.message) + '）'); await loadAll(); admEps(); }
}
async function toggleSeriesNum(sid) {
  const s = serById(sid), v = !s.nonum;
  try { await db.collection('podSeries').doc(sid).set({ nonum: v }, { merge: true }); s.nonum = v; admEps(); }
  catch (e) { toast('変えられませんでした（' + (e.code || e.message) + '）'); }
}
async function saveReorder() {
  const R = st.adm.reord;
  if (!R) return;
  const b = db.batch();
  R.ids.forEach((id, i) => { const e = epById(id); if (e.no !== i + 1) { e.no = i + 1; b.set(db.collection('podEps').doc(id), { no: i + 1 }, { merge: true }); } });
  try { await b.commit(); await relink([R.sid]); st.adm.reord = null; toast('順番を保存しました'); admEps(); }
  catch (e) { toast('保存できませんでした（' + (e.code || e.message) + '）'); await loadAll(); admEps(); }
}

// 回の編集（#/admin/ep/ID）：タイトル・シリーズ・音声・公開・問題・削除
function viewAdmEp(eid) {
  const ep = epById(eid), A = st.adm;
  if (!ep) { go('#/admin'); return; }
  const editing = A.qed && A.qed.eid === eid ? A.qed : null;
  if (hasTest(ep) && !editing && A.keyOf !== eid) {
    A.keyOf = eid; A.key = null;
    db.collection('podKeys').doc(eid).get().then((d) => { if (A.keyOf === eid) { A.key = d.exists ? d.data().a : null; render(); } }).catch(() => {});
  }
  let html = '<button class="back" data-act="go" data-h="#/admin">‹ 管理</button>'
    + '<div class="muted">' + esc(epLabel(ep)) + '</div><h2 class="ttl-l" style="margin-bottom:18px">' + esc(ep.title) + '</h2>'
    + '<div class="card"><label class="l">タイトル</label><input class="fld" id="ed-title" value="' + esc(ep.title) + '">'
    + '<label class="l">シリーズ</label><select class="fld" id="ed-ser">' + st.series.map((s) => '<option value="' + esc(s.id) + '"' + (s.id === ep.sid ? ' selected' : '') + '>' + esc(s.title) + '</option>').join('') + '</select>'
    + '<p class="muted" style="margin:0 0 10px">今は第' + ep.no + '回。順番は、管理の一覧でシリーズの「並べ替え」から変えます。シリーズを移すと、そのシリーズの最後に入ります。</p>'
    + '<button class="btn" data-act="edsave" data-id="' + esc(eid) + '">保存</button></div>';
  html += '<div class="card"><b>音声</b><p style="margin:6px 0">' + (hasAudio(ep) ? '✓ ' + fmt(ep.dur) + ' <span class="muted">' + esc(ep.file || '') + '</span>' : '<span class="muted">まだありません</span>') + '</p>'
    + '<div class="row2"><label class="btn sub sm">' + (hasAudio(ep) ? '差し替え' : '入れる') + '<input type="file" accept="audio/*,.m4a,.mp3" data-act="au1" data-id="' + esc(eid) + '" hidden></label>'
    + '<span style="flex:1"></span><span class="muted">公開</span><button class="sw' + (ep.pub ? ' on' : '') + '" data-act="pub" data-id="' + esc(eid) + '" aria-label="公開" ' + (hasAudio(ep) ? '' : 'disabled') + '></button></div></div>';
  html += '<div class="card"><b>確認テスト</b>';
  if (!editing) {
    if (!hasTest(ep)) html += '<p class="muted" style="margin:6px 0 10px">この回には問題がありません。問題を作ると、聞き終わった人が確認テストを受けられます。</p><button class="btn" data-act="qnew" data-id="' + esc(eid) + '">問題を作る（5問・3択）</button>';
    else {
      html += '<p class="muted" style="margin:6px 0 10px">聞き終わった人が受けられます。5問全部正解で合格。会員には、問題と選択肢の順番を毎回入れ替えて出します。</p>'
        + ep.qs.map((q, i) => '<div style="margin-bottom:10px"><b>Q' + (i + 1) + '</b> ' + esc(q.q) + '<br>' + q.c.map((c, j) => '<span class="muted">' + (A.key && A.key[i] === j ? '<b style="color:var(--ok)">✓ ' + esc(c) + '</b>' : esc(c)) + '</span>').join(' ／ ') + '</div>').join('')
        + '<div class="row2"><button class="btn sm" data-act="qedit" data-id="' + esc(eid) + '">直す</button><button class="btn ng sm" data-act="qdel" data-id="' + esc(eid) + '">テストをやめる</button></div>';
    }
  } else {
    html += '<p class="muted" style="margin:6px 0 10px">問題文・選択肢3つ・正解を入れてください（5問とも）。</p>';
    for (let i = 0; i < 5; i++) {
      const q = editing.qs[i];
      html += '<div class="q" style="background:var(--card2)"><div class="qt"><span>Q' + (i + 1) + '</span></div>'
        + '<textarea class="fld" rows="2" data-qf="q" data-i="' + i + '" placeholder="問題文">' + esc(q.q) + '</textarea>'
        + [0, 1, 2].map((j) => '<label class="row2" style="margin-bottom:6px"><input type="radio" name="qa' + i + '" data-qf="a" data-i="' + i + '" value="' + j + '" ' + (q.a === j ? 'checked' : '') + ' aria-label="正解"><input class="fld" style="margin:0;flex:1" data-qf="c" data-i="' + i + '" data-j="' + j + '" placeholder="選択肢' + (j + 1) + '" value="' + esc(q.c[j]) + '"></label>').join('')
        + '<p class="muted" style="margin:0;font-size:12px">左の丸を選んだ選択肢が正解</p></div>';
    }
    html += '<div class="err" id="q-err"></div><div class="row2"><button class="btn" data-act="qsave" data-id="' + esc(eid) + '">問題を保存</button><button class="btn sub" data-act="qcancel">やめる</button></div>';
  }
  html += '</div>';
  html += '<div class="card"><b>この回を削除</b><p class="muted" style="margin:6px 0 10px">音声と問題も消えます。聞いた人の記録は残ります。</p><button class="btn ng sm" data-act="epdel" data-id="' + esc(eid) + '">削除する</button></div>';
  view(html);
}
async function saveEpMeta(eid) {
  const ep = epById(eid), title = tx($('ed-title').value), sid = $('ed-ser').value;
  if (!title) { toast('タイトルを入れてください'); return; }
  const data = { title };
  const moving = sid !== ep.sid, old = ep.sid;
  if (moving) {
    data.sid = sid; data.no = epsOf(sid).reduce((m, e) => Math.max(m, e.no), 0) + 1; data.lv = serLv(serById(sid));
  }
  try {
    const b0 = db.batch();
    b0.set(db.collection('podEps').doc(eid), data, { merge: true });
    if (moving && st.src[eid]) b0.set(db.collection('podSrc').doc(eid), { lv: data.lv }, { merge: true });
    await b0.commit();
    Object.assign(ep, data);
    if (moving && st.src[eid]) st.src[eid].lv = data.lv;
    if (moving) {
      // 元のシリーズの番号を詰める
      const b = db.batch();
      epsOf(old).forEach((e, i) => { if (e.no !== i + 1) { e.no = i + 1; b.set(db.collection('podEps').doc(e.id), { no: i + 1 }, { merge: true }); } });
      await b.commit();
      await relink([old, sid]);
    }
    toast('保存しました'); render();
  } catch (e) { toast('保存できませんでした（' + (e.code || e.message) + '）'); }
}
function startQEdit(eid) {
  const ep = epById(eid), A = st.adm, has = hasTest(ep);
  A.qed = { eid, qs: [0, 1, 2, 3, 4].map((i) => {
    const q = has ? ep.qs[i] : null;
    return { q: q ? q.q : '', c: q ? q.c.slice() : ['', '', ''], a: has && A.key ? A.key[i] : null };
  }) };
  render();
}
async function saveQs(eid) {
  const ep = epById(eid), Q = st.adm.qed;
  const bad = Q.qs.findIndex((q) => !nm(q.q) || q.c.some((c) => !nm(c)) || ![0, 1, 2].includes(q.a));
  if (bad >= 0) { $('q-err').textContent = 'Q' + (bad + 1) + '：問題文・選択肢3つ・正解（左の丸）を入れてください'; return; }
  const qs = Q.qs.map((q) => ({ q: tx(q.q), c: q.c.map(tx) })), a = Q.qs.map((q) => q.a);
  try {
    const b = db.batch();
    b.set(db.collection('podEps').doc(eid), { qs, qn: 5 }, { merge: true });
    b.set(db.collection('podKeys').doc(eid), { a });
    await b.commit();
    Object.assign(ep, { qs, qn: 5 }); st.adm.qed = null; st.adm.keyOf = eid; st.adm.key = a;
    toast('問題を保存しました'); render();
  } catch (e) { toast('保存できませんでした（' + (e.code || e.message) + '）'); }
}
async function deleteQs(eid) {
  if (!confirm('この回の確認テストをやめますか？（問題を消します。受けた人の記録は残ります）')) return;
  try {
    const b = db.batch();
    b.set(db.collection('podEps').doc(eid), { qs: [], qn: 0 }, { merge: true });
    b.delete(db.collection('podKeys').doc(eid));
    await b.commit();
    Object.assign(epById(eid), { qs: [], qn: 0 }); st.adm.key = null;
    toast('テストをやめました'); render();
  } catch (e) { toast('変えられませんでした（' + (e.code || e.message) + '）'); }
}
async function deleteEp(eid) {
  const ep = epById(eid);
  if (!confirm('「' + ep.title + '」を削除しますか？\n音声と問題も消えます。')) return;
  if (!confirm('本当に削除しますか？（元に戻せません）')) return;
  try {
    const b = db.batch();
    b.delete(db.collection('podEps').doc(eid)); b.delete(db.collection('podKeys').doc(eid)); b.delete(db.collection('podSrc').doc(eid));
    await b.commit();
    const pth = (st.src[eid] && st.src[eid].path) || ep.path;
    if (pth) storage.ref(pth).delete().catch(() => {});
    delete st.src[eid];
    st.eps = st.eps.filter((e) => e.id !== eid);
    const b2 = db.batch();
    epsOf(ep.sid).forEach((e, i) => { if (e.no !== i + 1) { e.no = i + 1; b2.set(db.collection('podEps').doc(e.id), { no: i + 1 }, { merge: true }); } });
    await b2.commit(); await relink([ep.sid]);
    toast('削除しました'); go('#/admin');
  } catch (e) { toast('削除できませんでした（' + (e.code || e.message) + '）'); }
}

// 問題の CSV（任意）：「シリーズ＋回」で、音声を入れた回に合わせる。回は作らない
async function readCsvText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); } catch (e) { return new TextDecoder('shift_jis').decode(buf); }
}
function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}
function planCsv(rows) {
  const errs = [], eps = {};
  if (rows.length && /シリーズ/.test(rows[0][0])) rows = rows.slice(1);
  const num = (x) => parseInt(String(x).normalize('NFKC').replace(/[^0-9]/g, ''), 10);
  rows.forEach((r, i) => {
    const ln = i + 2, c = r.map((x) => String(x || '').trim());
    const [ser, noS, , qnS, q, c1, c2, c3, ansS] = c;
    const no = num(noS), qn = num(qnS), ans = num(ansS);
    if (!ser || !no || !qn || !q || !c1 || !c2 || !c3 || !(ans >= 1 && ans <= 3)) { errs.push(ln + '行目：空の欄があるか、回・問題番号・正解の番号（1〜3）が数字でない'); return; }
    const k = nm(ser) + '\u0000' + no;
    const e = eps[k] || (eps[k] = { ser: nm(ser), no, qs: {} });
    if (e.qs[qn]) errs.push(ln + '行目：' + ser + ' 第' + no + '回の問題' + qn + 'が2つある');
    e.qs[qn] = { q, c: [c1, c2, c3], a: ans - 1 };
  });
  const list = Object.values(eps);
  list.forEach((e) => { const n = Object.keys(e.qs).length; if (n !== 5) errs.push(e.ser + ' 第' + e.no + '回：問題が' + n + '問（5問にしてください）'); });
  return { errs, list };
}
async function onCsv(file) {
  const pl = planCsv(parseCsv(await readCsvText(file)));
  const hit = [], miss = [];
  pl.list.forEach((e) => { const s = serByName(e.ser), ep = s && epAt(s.id, e.no); if (ep) hit.push({ e, ep }); else miss.push(e); });
  let log = '回 ' + pl.list.length + '（音声の回と合う ' + hit.length + '・合わない ' + miss.length + '）\n';
  hit.forEach((h) => { log += '・' + epLabel(h.ep) + '「' + h.ep.title + '」' + (hasTest(h.ep) ? '（今の問題を上書き）' : '') + '\n'; });
  if (miss.length) log += '\n⚠ 音声の回が見つからないので入れません（先に音声を入れるか、シリーズ名・回を確かめてください）：\n' + miss.slice(0, 30).map((e) => '・' + e.ser + ' 第' + e.no + '回').join('\n') + '\n';
  if (pl.errs.length) log += '\n⚠ 直してからもう一度選んでください：\n' + pl.errs.slice(0, 30).join('\n') + (pl.errs.length > 30 ? '\n…ほか ' + (pl.errs.length - 30) + ' 件' : '');
  st.adm.csv = { hit, log, ok: !pl.errs.length && hit.length > 0 };
  admEps();
}
async function csvGo() {
  const C = st.adm.csv;
  if (!C || !C.ok) return;
  try {
    for (let i = 0; i < C.hit.length; i += 200) {
      const b = db.batch();
      C.hit.slice(i, i + 200).forEach(({ e, ep }) => {
        const qn = Object.keys(e.qs).map(Number).sort((x, y) => x - y);
        const qs = qn.map((n) => ({ q: tx(e.qs[n].q), c: e.qs[n].c.map(tx) })), a = qn.map((n) => e.qs[n].a);
        b.set(db.collection('podEps').doc(ep.id), { qs, qn: 5 }, { merge: true });
        b.set(db.collection('podKeys').doc(ep.id), { a });
        Object.assign(ep, { qs, qn: 5 });
      });
      await b.commit();
    }
    toast('問題を入れました（' + C.hit.length + '回）');
    st.adm.csv = null; admEps();
  } catch (e) { console.warn('csv', e); toast('入れられませんでした（' + (e.code || e.message) + '）'); await loadAll(); admEps(); }
}
// 聞ける人
async function admPeople() {
  const A = st.adm;
  $('adm').innerHTML = '<div class="card muted">読み込み中…</div>';
  try {
    if (!A.users) { const s = await db.collection('users').get(); A.users = s.docs.map((d) => Object.assign({ id: d.id }, d.data())); }
    const a = await db.collection('podAccess').get();
    A.acc = {}; a.docs.forEach((d) => { A.acc[d.id] = d.data(); });
  } catch (e) { $('adm').innerHTML = '<div class="card">読み込めませんでした（' + esc(e.code || e.message) + '）</div>'; return; }
  drawPeople();
  loadTitles();
}
// 聞ける人のタイトル（受付の名簿）。読むのは聞ける人の分だけ（読み取りの数を増やしすぎない）。名簿を読めない時は「？」
async function loadTitles() {
  const A = st.adm; A.ti = A.ti || {};
  const ids = Object.keys(A.acc).filter((uid) => !(uid in A.ti));
  await Promise.all(ids.map(async (uid) => {
    const u = A.users.find((x) => x.id === uid);
    if (!u || !u.ckNo) { A.ti[uid] = { link: false }; return; }
    try { const m = await db.collection('checkinMembers').doc(String(u.ckNo)).get(); A.ti[uid] = { link: true, m: m.exists ? m.data() : null }; }
    catch (e) { A.ti[uid] = { link: true, err: true }; }
  }));
  if ($('plist')) drawPeople();
}
function judgeTxt(uid) {
  const A = st.adm, ac = A.acc[uid], t = A.ti && A.ti[uid];
  if (OWNERS.indexOf(uid) >= 0 || (ac && ac.all)) return 'すべて';
  if (ac && ac.mgr) return 'すべて（運ぶ人）';
  if (!ac) return '';
  if (!t) return '…';
  if (!t.link) return 'BM（名簿と紐付けなし）';
  if (t.err) return '？（名簿を読めません）';
  const r = rankOf(t.m);
  return LV_NAME[r] + 'まで' + (titleOf(t.m) ? '（' + titleOf(t.m) + '）' : '');
}
// 聞ける人：探す欄は描き直さない（描き直すと、日本語の変換が途中で消える）。下の一覧と人数だけを描き直す
function drawPeople() {
  const A = st.adm;
  if (!$('pq')) {
    $('adm').innerHTML = '<div class="card"><p class="muted" style="margin-top:0">聞ける人：<b style="color:var(--text)" id="pcount"></b>（オーナーはいつでも聞けます）。退会（無効）にした人は、ここに残っていても聞けません。'
      + '<br>開く回は、受付の名簿のタイトルで決まります（BR・GOLD・LAPIS＝BR の回まで、RUBY 以上＝すべて）。NAVIGATOR のアカウントが名簿と紐付いていない人は BM の回だけです。「テスター」を入れた人は、タイトルに関係なくすべて聞けます。'
      + (st.owner ? '<br>「運ぶ人」は、音声・問題を入れたり、聞ける人を選んだりできる人です（付け外しはオーナーだけ）。' : '') + '</p>'
      + '<input class="fld" id="pq" placeholder="名前・ユニオン・メールで探す" value="' + esc(A.q || '') + '"><div id="plist"></div></div>';
    const q = $('pq');
    const upd = () => { A.q = q.value; drawPeople(); };
    q.addEventListener('input', (ev) => { if (!ev.isComposing) upd(); });   // 変換中は待つ
    q.addEventListener('compositionend', upd);                              // 確定したら探す
  }
  const qy = norm(A.q || '');
  const L = A.users.filter((u) => !qy || norm((u.name || '') + (u.union || '') + (u.email || '')).indexOf(qy) >= 0)
    .sort((x, y) => (A.acc[y.id] ? 1 : 0) - (A.acc[x.id] ? 1 : 0) || String(x.name || '').localeCompare(String(y.name || ''), 'ja'));
  $('pcount').textContent = Object.keys(A.acc).length + '人';
  $('plist').innerHTML = '<table class="t"><tr><th>名前</th><th>聞ける</th><th>テスター</th>' + (st.owner ? '<th>運ぶ人</th>' : '') + '</tr>'
    + L.slice(0, 300).map((u) => {
      const ac = A.acc[u.id], off = u.status === 'disabled', own = OWNERS.indexOf(u.id) >= 0;
      const jt = judgeTxt(u.id);
      return '<tr><td>' + esc(u.name || '（名前なし）') + (off ? ' <span class="tag">退会</span>' : '') + (own ? ' <span class="tag ok">オーナー</span>' : '') + '<br><span class="muted">' + esc(u.union || '') + '</span>'
        + (jt ? '<br><span class="muted" data-judge="' + esc(u.id) + '">開く回：' + esc(jt) + '</span>' : '') + '</td>'
        + '<td><button class="sw' + (ac || own ? ' on' : '') + '" data-act="acc" data-id="' + esc(u.id) + '" ' + (own || (ac && ac.mgr && !st.owner) ? 'disabled' : '') + ' aria-label="聞ける"></button></td>'
        + '<td><button class="sw' + ((ac && ac.all) || own ? ' on' : '') + '" data-act="tester" data-id="' + esc(u.id) + '" ' + (own || !ac ? 'disabled' : '') + ' aria-label="テスター"></button></td>'
        + (st.owner ? '<td><button class="sw mgr' + (ac && ac.mgr ? ' on' : '') + '" data-act="mgr" data-id="' + esc(u.id) + '" ' + (own ? 'disabled' : '') + ' aria-label="運ぶ人"></button></td>' : '') + '</tr>';
    }).join('') + '</table>'
    + (!L.length ? '<p class="muted">見つかりません。NAVIGATOR のアカウントがある人だけが出ます（名前の書き方・メールでも探せます）。</p>' : '')
    + (L.length > 300 ? '<p class="muted">ほか ' + (L.length - 300) + ' 人（探す欄で絞ってください）</p>' : '');
}
async function setAccess(uid, on, mgr, all) {
  const A = st.adm, u = A.users.find((x) => x.id === uid), ref = db.collection('podAccess').doc(uid), was = A.acc[uid] || {};
  try {
    if (on) {
      const d = { name: (u && u.name) || '', mgr: !!mgr, all: all == null ? !!was.all : !!all, by: st.user.uid, at: FV.serverTimestamp() };
      await ref.set(d); A.acc[uid] = d;
    } else { await ref.delete(); delete A.acc[uid]; }
    drawPeople(); loadTitles();
  } catch (e) { toast('変えられませんでした（' + (e.code || e.message) + '）'); }
}
// 記録（リーダー用の画面の下書き）：人ごとに、聞き終わり・合格の数と、シリーズごとにどこまで合格したか
async function admRec() {
  $('adm').innerHTML = '<div class="card muted">読み込み中…</div>';
  let docs, acc = {};
  try {
    const [p, a] = await Promise.all([db.collection('podProg').get(), db.collection('podAccess').get()]);
    docs = p.docs.map((d) => d.data()); a.docs.forEach((d) => { acc[d.id] = d.data(); });
  } catch (e) { $('adm').innerHTML = '<div class="card">読み込めませんでした（' + esc(e.code || e.message) + '）</div>'; return; }
  const by = {};
  docs.forEach((d) => { (by[d.uid] = by[d.uid] || []).push(d); });
  Object.keys(acc).forEach((u) => { by[u] = by[u] || []; });
  const ts = (x) => (x && x.toMillis ? x.toMillis() : 0);
  const rows = Object.keys(by).map((uid) => {
    const L = by[uid], last = Math.max(0, ...L.map((d) => ts(d.at)));
    const fin = (d) => { const e = epById(d.eid); return e && (hasTest(e) ? d.passedAt : d.heardAt); };
    const ser = st.series.map((s) => { const ok = L.filter((d) => (epById(d.eid) || {}).sid === s.id && fin(d)).map((d) => epById(d.eid).no); return ok.length ? s.title + ' 第' + Math.max(...ok) + '回まで' : ''; }).filter(Boolean);
    return { uid, name: (acc[uid] && acc[uid].name) || (st.adm.users && (st.adm.users.find((u) => u.id === uid) || {}).name) || uid.slice(0, 6), heard: L.filter((d) => d.heardAt).length, pass: L.filter((d) => d.passedAt).length, tries: L.reduce((n, d) => n + (d.tries || 0), 0), last, ser };
  }).sort((a, b) => b.pass - a.pass || b.heard - a.heard || b.last - a.last);
  const day = (ms) => { if (!ms) return '—'; const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate(); };
  $('adm').innerHTML = '<div class="card"><p class="muted" style="margin-top:0">全部で ' + st.eps.filter((e) => e.pub).length + ' 回公開中。人ごとの「聞き終わった回」「テストに合格した回」の数と、シリーズごとにどこまで進んだか（問題のある回は合格、無い回は聞き終わりまで）です。</p>'
    + '<table class="t"><tr><th>名前</th><th>聞き終わり</th><th>合格</th><th>受けた</th><th>最後</th></tr>'
    + rows.map((r) => '<tr><td>' + esc(r.name) + (r.ser.length ? '<br><span class="muted">' + esc(r.ser.join(' ／ ')) + '</span>' : '') + '</td><td>' + r.heard + '</td><td>' + r.pass + '</td><td>' + r.tries + '</td><td>' + day(r.last) + '</td></tr>').join('')
    + '</table></div>';
}

// ---------- 操作 ----------
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act, id = b.dataset.id, A = st.adm;
  if (act === 'go') { go(b.dataset.h); return; }
  if (act === 'login') {
    const m = $('li-mail').value.trim(), p = $('li-pass').value;
    if (!m || !p) { $('li-err').textContent = 'メールアドレスとパスワードを入れてください'; return; }
    b.disabled = true;
    try { await auth.signInWithEmailAndPassword(m, p); }
    catch (e) { b.disabled = false; $('li-err').textContent = /wrong-password|invalid-credential|user-not-found|invalid-login/.test(e.code || '') ? 'メールアドレスかパスワードがちがいます' : (/too-many/.test(e.code || '') ? 'しばらく時間をおいてお試しください' : 'ログインできませんでした（' + (e.code || '') + '）'); }
    return;
  }
  if (act === 'reset') {
    const m = ($('li-mail').value || '').trim();
    if (!m) { $('li-err').textContent = '先にメールアドレスを入れてください'; return; }
    try { await auth.sendPasswordResetEmail(m); toast('パスワードを決め直すメールを送りました', 4000); } catch (e) { $('li-err').textContent = '送れませんでした（' + (e.code || '') + '）'; }
    return;
  }
  if (act === 'logout') { closePlayer(); auth.signOut(); location.hash = ''; return; }
  if (act === 'menu') { if (confirm((st.prof && st.prof.name ? st.prof.name + ' さん\n' : '') + (st.user.email || '') + '\n\nログアウトしますか？')) { closePlayer(); auth.signOut(); location.hash = ''; } return; }
  if (act === 'play') { playEp(id, b.dataset.from != null ? Number(b.dataset.from) : undefined); return; }
  if (act === 'toggle') { if (!cur) return; if (au.paused) au.play().catch(() => {}); else au.pause(); return; }
  if (act === 'back') { au.currentTime = Math.max(0, au.currentTime - 15); return; }
  if (act === 'rate') { toggleRates(); return; }
  if (act === 'auto') { remember('pod-auto', autoOn() ? '0' : '1'); updatePlayer(); toast(autoOn() ? '連続再生：聞き終わったら次の回へ進みます' : '連続再生をやめました'); if (autoOn() && cur) prefetchNext(epById(cur.eid)); return; }
  if (act === 'setrate') { const r = Number(b.dataset.r); au.playbackRate = r; au.defaultPlaybackRate = r; remember('pod-rate', String(r)); toggleRates(false); updatePlayer(); return; }
  if (act === 'test') { startTest(id); return; }
  if (act === 'pick') { st.test.pick[Number(b.dataset.q)] = Number(b.dataset.c); const y = window.scrollY; viewTest(st.test.eid); window.scrollTo(0, y); return; }
  if (act === 'submit') { submitTest(); return; }
  // 管理
  if (act === 'upgo') { upGo(); return; }
  if (act === 'uppick') { const r = A.up && A.up.rows[Number(b.dataset.i)]; if (r && !A.up.busy) { r.pick = b.dataset.v; admEps(); } return; }
  if (act === 'upclear') { A.up = null; admEps(); return; }
  if (act === 'pub') { togglePub(id); return; }
  if (act === 'sup' || act === 'sdown') { moveSeries(id, act === 'sup' ? -1 : 1); return; }
  if (act === 'sren') { renameSeries(id); return; }
  if (act === 'sdel') { deleteSeries(id); return; }
  if (act === 'snum') { toggleSeriesNum(id); return; }
  if (act === 'unheard') { remember('pod-unheard', b.dataset.v === '1' ? '1' : '0'); render(); return; }
  if (act === 'reord') { A.reord = { sid: id, ids: epsOf(id).map((e) => e.id) }; admEps(); return; }
  if (act === 'rup' || act === 'rdown') { const R = A.reord, i = Number(b.dataset.i), j = i + (act === 'rup' ? -1 : 1); [R.ids[i], R.ids[j]] = [R.ids[j], R.ids[i]]; admEps(); return; }
  if (act === 'rsave') { saveReorder(); return; }
  if (act === 'rcancel') { A.reord = null; admEps(); return; }
  if (act === 'edsave') { saveEpMeta(id); return; }
  if (act === 'qnew' || act === 'qedit') { startQEdit(id); return; }
  if (act === 'qsave') { saveQs(id); return; }
  if (act === 'qcancel') { A.qed = null; render(); return; }
  if (act === 'qdel') { deleteQs(id); return; }
  if (act === 'epdel') { deleteEp(id); return; }
  if (act === 'csvgo') { b.disabled = true; csvGo(); return; }
  if (act === 'acc') { setAccess(id, !A.acc[id], false); return; }
  if (act === 'mgr') { const ac = A.acc[id]; setAccess(id, true, !(ac && ac.mgr)); return; }
  if (act === 'tester') { const ac = A.acc[id]; if (ac) setAccess(id, true, !!ac.mgr, !ac.all); return; }
});
// 入力：音声の下見の表・問題の入力欄（打つたびに描き直さない）
document.addEventListener('input', (ev) => {
  const t = ev.target, d = t.dataset || {};
  if (d.up && st.adm.up) { const r = st.adm.up.rows[Number(d.i)]; if (d.up === 'no') { r.no = parseInt(t.value, 10) || 0; r.auto = false; delete r.gno; } else r[d.up] = t.value; delete r.pick; return; }
  if (d.qf && st.adm.qed) { const q = st.adm.qed.qs[Number(d.i)]; if (d.qf === 'q') q.q = t.value; else if (d.qf === 'c') q.c[Number(d.j)] = t.value; return; }
});
document.addEventListener('change', async (ev) => {
  const t = ev.target, d = t.dataset || {};
  if (t.id === 'csv' && t.files[0]) { onCsv(t.files[0]); return; }
  if (t.id === 'aufiles' && t.files.length) { onAuFiles(t.files); return; }
  if (t.id === 'up-pub' && st.adm.up) { st.adm.up.pub = t.checked; return; }
  if (d.act === 'slv') { setSeriesLv(d.id, Number(t.value)); return; }
  if (d.up && st.adm.up) { if (d.up !== 'no') numberRows(st.adm.up.rows); admEps(); return; }   // 欄を離れたら、番号の無い行の番号と、新しい回／差し替えの表示を直す
  if (d.qf === 'a' && st.adm.qed) { st.adm.qed.qs[Number(d.i)].a = Number(t.value); return; }
  if (d.act === 'au1' && t.files[0]) {
    const lab = t.closest('label'); if (lab) lab.firstChild.textContent = 'アップロード中…';
    try { await uploadAudio(d.id, t.files[0], (p) => { if (lab) lab.firstChild.textContent = p; }); toast('入れました'); }
    catch (e) { console.warn('up1', e); toast('入れられませんでした（' + (e.code || e.message) + '）'); }
    rerenderAdm();
  }
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.target.id === 'li-pass' || ev.target.id === 'li-mail')) document.querySelector('[data-act="login"]').click(); });

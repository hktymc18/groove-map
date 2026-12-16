/* 🎧 NAVIGATOR pod — 勉強用の音声（ナギとユイ）を聞くアプリ
 * ・ログインは NAVIGATOR と同じ（Firebase プロジェクト hotlist-21865 のアカウント）
 * ・聞ける人＝オーナー、または podAccess/{uid} がある人。退会（users.status=='disabled'）・名簿で無効の人はルールで読めない
 * ・1回目は早送り・速さの変更ができない（戻す・止めるはOK）。9割聞くと「聞き終わり」（podProg.heardAt）
 * ・聞き終わったら確認テスト（5問・3択。問題と選択肢は毎回シャッフル）。5問全部正解で合格（podProg.passedAt）→ 同じシリーズの次の回が開く
 *   アプリは正解を知らない。点数は「ルールが正解と照らして合っている時だけ書ける」ので、5点から順に書いてみて通った点が点数
 * ・データの形と権限は firestore.rules の「NAVIGATOR pod」と storage.rules
 * ・運ぶ人（オーナー・podAccess.mgr）は ⚙ から、問題のCSVの取り込み・音声のアップロード・聞ける人の付け外し・記録を見る
 */
'use strict';
const APP_VER = 'pod v1';
const OWNERS = ['j2DPDAccCygHmR9i5K3bTvHnH0V2', 'E4WT7EHai5c6WANUgASz42Euu1y1'];
const HEARD_RATIO = 0.9;      // 9割聞いたら聞き終わり
const SAVE_EVERY = 60000;     // 再生中、記録を書く間隔（ミリ秒）
const RATES = [1, 1.25, 1.5, 1.75, 2];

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

const st = { user: null, prof: null, mgr: false, owner: false, series: [], eps: [], prog: {}, loaded: false, test: null, adm: {} };
const $ = (id) => document.getElementById(id);
const au = $('au');

// ---------- 小物 ----------
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmt(sec) { sec = Math.max(0, Math.floor(sec || 0)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
function pad3(n) { return String(n).padStart(3, '0'); }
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
const isOpen = (ep) => !ep.prev || isPassed(ep.prev);
const hasAudio = (ep) => !!ep.path;
const hasTest = (ep) => Array.isArray(ep.qs) && ep.qs.length === 5;
function epLabel(ep) { const s = serById(ep.sid); return (s ? s.title + ' ' : '') + '第' + ep.no + '回'; }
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
  st.loaded = true;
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
  view('<div class="hd"><h1>NAVIGATOR <small>pod</small></h1></div>'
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
  view('<div class="hd"><h1>NAVIGATOR <small>pod</small></h1></div>'
    + '<div class="card center"><div style="font-size:40px">🎧</div><p>' + msg + '</p>'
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
    await loadAll();
    render();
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
  if ((m = h.match(/^#\/ep\/(.+)$/))) return viewEp(decodeURIComponent(m[1]));
  if ((m = h.match(/^#\/test\/(.+)$/))) return viewTest(decodeURIComponent(m[1]));
  if (h.indexOf('#/admin') === 0 && st.mgr) return viewAdmin(h.split('/')[2] || 'eps');
  return viewHome();
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

function epState(ep) {
  if (!isOpen(ep)) return { tag: '<span class="tag">🔒</span>', txt: '前の回のテストに合格すると開きます', lock: true };
  if (!hasAudio(ep)) return { tag: '<span class="tag">準備中</span>', txt: '音声の準備中です' };
  if (isPassed(ep.id)) return { tag: '<span class="tag ok">合格</span>', txt: '聞き終わり・テスト合格' };
  if (isHeard(ep.id)) { const p = P(ep.id); return { tag: '<span class="tag heard">テスト待ち</span>', txt: p.tries ? '前回のテスト ' + p.score + ' / 5' : '聞き終わり。確認テストを受けられます' }; }
  const pos = resumePos(ep);
  if (pos > 0) return { tag: '<span class="tag new">途中</span>', txt: '続きから ' + fmt(pos) + (ep.dur ? ' / ' + fmt(ep.dur) : ''), pct: ep.dur ? Math.min(100, (P(ep.id).far || pos) / ep.dur * 100) : 0 };
  return { tag: '<span class="tag new">NEW</span>', txt: ep.dur ? fmt(ep.dur) : '未再生' };
}
// 次に聞く回：最後に聞いた回が途中ならそれ。でなければ、シリーズ順で最初の「開いていて合格していない」回
function nextEp() {
  const last = epById(recall('pod-last') || '');
  if (last && isOpen(last) && hasAudio(last) && !isHeard(last.id) && resumePos(last) > 0) return { ep: last, resume: true };
  for (const s of st.series) for (const e of epsOf(s.id)) if (isOpen(e) && hasAudio(e) && !isPassed(e.id)) return { ep: e, resume: resumePos(e) > 0 };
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
  const shown = st.series.filter((s) => epsOf(s.id).length);
  if (!shown.length) html += '<div class="card center muted">まだ音声がありません。<br>準備ができたら、ここに並びます。</div>';
  shown.forEach((s) => {
    const L = epsOf(s.id), done = L.filter((e) => isPassed(e.id)).length;
    html += '<div class="ser"><h2>' + esc(s.title) + '<span class="cnt">' + done + ' / ' + L.length + ' 回 合格</span></h2>'
      + '<div class="bar"><i style="width:' + (L.length ? done / L.length * 100 : 0) + '%"></i></div>';
    L.forEach((e) => {
      const x = epState(e);
      html += '<button class="ep' + (x.lock ? ' lock' : '') + (cur && cur.eid === e.id ? ' now' : '') + '" data-act="go" data-h="#/ep/' + encodeURIComponent(e.id) + '">'
        + '<span class="no">' + e.no + '</span><span class="t"><b>' + esc(e.title) + '</b><span class="st">' + esc(x.txt) + '</span>'
        + (x.pct ? '<span class="prog" style="display:block"><i style="width:' + x.pct + '%"></i></span>' : '') + '</span>' + x.tag + '</button>';
    });
    html += '</div>';
  });
  html += '<p class="muted" style="text-align:center;font-size:11px">' + esc(APP_VER) + '</p>';
  view(html);
}
function viewEp(eid) {
  const ep = epById(eid);
  if (!ep) { go('#/'); return; }
  const x = epState(ep), p = P(eid), heard = isHeard(eid);
  let html = '<button class="back" data-act="go" data-h="#/">‹ 一覧</button>'
    + '<div class="card"><div class="muted">' + esc(epLabel(ep)) + (ep.dur ? ' ・ ' + fmt(ep.dur) : '') + '</div>'
    + '<h2 style="margin:4px 0 8px;font-size:19px">' + esc(ep.title) + '</h2>'
    + '<div class="row2">' + x.tag + '<span class="muted">' + esc(x.txt) + '</span></div>';
  if (x.lock) html += '<p class="muted">前の回の確認テストに5問全部正解すると、この回が開きます。</p></div>';
  else {
    if (hasAudio(ep)) {
      const pos = resumePos(ep), playing = cur && cur.eid === eid && !au.paused;
      html += '<div style="margin-top:14px" class="row2"><button class="btn" data-act="play" data-id="' + esc(eid) + '">' + (playing ? ICON_PAUSE.replace('<svg', '<svg width="18" height="18"') + ' 一時停止' : ICON_PLAY.replace('<svg', '<svg width="18" height="18"') + (pos > 0 ? ' 続きから再生（' + fmt(pos) + '）' : ' 再生')) + '</button>'
        + (pos > 0 && heard ? '<button class="btn sub" data-act="play" data-id="' + esc(eid) + '" data-from="0">最初から</button>' : '') + '</div>';
      if (!heard) html += '<div class="rule">1回目は、早送り・速さの変更はできません（戻す・一時停止はできます）。9割聞くと「聞き終わり」になり、確認テストを受けられます。</div>';
      else html += '<p class="muted" style="margin-bottom:0">聞き終わった回は、早送りと速さの変更ができます。</p>';
    }
    html += '</div>';
    html += '<div class="card"><b>確認テスト</b><p class="muted" style="margin:4px 0 10px">5問・3択。5問全部正解で、次の回が開きます。何回でもやり直せます。</p>';
    if (!hasTest(ep)) html += '<p class="muted">問題の準備中です。</p>';
    else if (!heard) html += '<button class="btn wide" disabled>聞き終わると受けられます</button>';
    else html += '<button class="btn wide" data-act="test" data-id="' + esc(eid) + '">' + (isPassed(eid) ? 'もう一度受ける' : (p.tries ? 'もう一度チャレンジ' : 'テストを受ける')) + '</button>';
    if (p.tries) html += '<p class="muted" style="margin:10px 0 0">受けた回数 ' + p.tries + ' 回 ・ 前回 ' + p.score + ' / 5' + (isPassed(eid) ? ' ・ 合格済み' : '') + '</p>';
    html += '</div>';
  }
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
    + '<div class="muted">' + esc(epLabel(ep)) + '</div><h2 style="margin:2px 0 12px;font-size:18px">確認テスト ・ ' + esc(ep.title) + '</h2>';
  if (t.result) {
    const r = t.result;
    if (r.score === 5) {
      const nx = epsOf(ep.sid).find((e) => e.prev === eid);
      html += '<div class="card result"><div style="font-size:42px">🎉</div><div class="big" style="color:var(--ok)">合格！</div><p>5問全部正解です。</p>'
        + (nx ? '<p>次の回「' + esc(nx.title) + '」が開きました。</p><button class="btn wide" data-act="go" data-h="#/ep/' + encodeURIComponent(nx.id) + '">次の回へ</button>'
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
const urlCache = {};
async function playEp(eid, from) {
  const ep = epById(eid);
  if (!ep || !hasAudio(ep) || !isOpen(ep)) return;
  if (cur && cur.eid === eid && from == null) { if (au.paused) au.play().catch(() => {}); else au.pause(); return; }
  if (cur && cur.eid !== eid) flush();
  const p = P(eid);
  cur = { eid, far: Math.max(p.far || 0, Number(recall('pod-far-' + eid) || 0)), heard: isHeard(eid), wall: performance.now(), savedAt: Date.now() };
  remember('pod-last', eid);
  $('pl-ttl').textContent = epLabel(ep) + ' ・ ' + ep.title;
  $('player').hidden = false;
  try {
    const url = urlCache[ep.path] || await storage.ref(ep.path).getDownloadURL();
    urlCache[ep.path] = url;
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
  } catch (e) { console.warn('play', e); toast('再生できませんでした（' + ((e && (e.code || e.name)) || '不明') + '）。'); }
  setMediaSession(ep);
  updatePlayer();
  render();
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
    toast('聞き終わりました。確認テストを受けられます', 4000);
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
au.addEventListener('ended', () => { if (cur) { const d = epDur(); if (d) cur.far = Math.max(cur.far, d); } checkHeard(); flush(); updatePlayer(); render(); });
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
  $('pl-note').textContent = cur.heard ? '' : '1回目：早送り・速さの変更はできません（' + Math.round(HEARD_RATIO * 100) + '%で聞き終わり）';
}
function setMediaSession(ep) {
  if (!('mediaSession' in navigator) || !ep) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: ep.title, artist: 'NAVIGATOR pod', album: epLabel(ep),
      artwork: [{ src: 'icon-192.png?v=1', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png?v=1', sizes: '512x512', type: 'image/png' }] });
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
function viewAdmin(tab) {
  const tabs = [['eps', '回と問題'], ['people', '聞ける人'], ['rec', '記録']];
  let html = '<button class="back" data-act="go" data-h="#/">‹ 一覧</button><div class="hd"><h1>管理</h1></div>'
    + '<div class="tabs">' + tabs.map((t) => '<button data-act="go" data-h="#/admin/' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</button>').join('') + '</div><div id="adm"></div>';
  view(html);
  if (tab === 'people') return admPeople();
  if (tab === 'rec') return admRec();
  return admEps();
}
function admEps() {
  const A = st.adm;
  let html = '<div class="card"><b>問題のCSVを取り込む</b>'
    + '<p class="muted" style="margin:4px 0 8px">列：シリーズ、回、完成名、問題番号、問題、選択肢1、選択肢2、選択肢3、正解の番号（1〜3）。1行目が見出しなら飛ばします。<br>同じシリーズ・同じ回は上書きします（音声と公開の設定はそのまま）。</p>'
    + '<input type="file" id="csv" accept=".csv,text/csv">'
    + (A.csv ? '<pre class="log">' + esc(A.csv.log) + '</pre>' + (A.csv.ok ? '<button class="btn wide" data-act="csvgo">この内容で取り込む</button>' : '') : '')
    + '</div>';
  html += '<div class="card"><b>音声をまとめて入れる</b>'
    + '<p class="muted" style="margin:4px 0 8px">m4a を選ぶと、ファイル名と「完成名」が同じ回に自動で合わせます。合わない物は右で回を選んでください。入れた回は公開されます。</p>'
    + '<input type="file" id="aufiles" accept="audio/*,.m4a,.mp3" multiple>';
  if (A.files && A.files.length) {
    html += '<table class="t" style="margin-top:8px"><tr><th>ファイル</th><th>入れる回</th></tr>'
      + A.files.map((f, i) => '<tr><td style="word-break:break-all">' + esc(f.file.name) + (f.st ? '<br><span class="muted">' + esc(f.st) + '</span>' : '') + '</td><td><select class="fld" style="margin:0" data-act="aupick" data-i="' + i + '"><option value="">（選ぶ）</option>'
        + st.series.map((s) => epsOf(s.id).map((e) => '<option value="' + esc(e.id) + '"' + (f.eid === e.id ? ' selected' : '') + '>' + esc(s.title + ' ' + e.no + ' ' + e.title) + '</option>').join('')).join('') + '</select></td></tr>').join('')
      + '</table><button class="btn wide" style="margin-top:10px" data-act="auup" ' + (A.uploading ? 'disabled' : '') + '>' + (A.uploading ? 'アップロード中…' : '選んだ回に入れる') + '</button>';
  }
  html += '</div>';
  if (!st.series.length) html += '<div class="card muted">まだシリーズがありません。上で問題のCSVを取り込むと、シリーズと回ができます。</div>';
  st.series.forEach((s) => {
    const L = epsOf(s.id);
    html += '<div class="card"><b>' + esc(s.title) + '</b> <span class="muted">' + L.length + '回</span><table class="t" style="margin-top:6px">'
      + '<tr><th>回</th><th>完成名</th><th>音声</th><th>問題</th><th>公開</th></tr>'
      + L.map((e) => '<tr><td>' + e.no + '</td><td>' + esc(e.title) + '</td><td>' + (e.path ? '✓ ' + fmt(e.dur) : '<span class="muted">なし</span>')
        + '<br><label class="btn sub sm" style="margin-top:4px">' + (e.path ? '差し替え' : '入れる') + '<input type="file" accept="audio/*,.m4a,.mp3" data-act="au1" data-id="' + esc(e.id) + '" hidden></label></td>'
        + '<td>' + (hasTest(e) ? '5問' : '<span style="color:var(--ng)">' + ((e.qs || []).length) + '問</span>') + '</td>'
        + '<td><button class="sw' + (e.pub ? ' on' : '') + '" data-act="pub" data-id="' + esc(e.id) + '" aria-label="公開" ' + (e.path ? '' : 'disabled') + '></button></td></tr>').join('')
      + '</table></div>';
  });
  $('adm').innerHTML = html;
}
// CSV を読む（UTF-8。読めなければ Shift_JIS）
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
// 行を回ごとにまとめ、おかしい所を数える
function planCsv(rows) {
  const errs = [], eps = {}, serOrder = [];
  if (rows.length && /シリーズ/.test(rows[0][0])) rows = rows.slice(1);
  rows.forEach((r, i) => {
    const ln = i + 2;
    const c = r.map((x) => String(x || '').trim());
    const [ser, noS, title, qnS, q, c1, c2, c3, ansS] = c;
    const no = parseInt(String(noS).normalize('NFKC').replace(/[^0-9]/g, ''), 10), qn = parseInt(String(qnS).normalize('NFKC').replace(/[^0-9]/g, ''), 10), ans = parseInt(String(ansS).normalize('NFKC').replace(/[^0-9]/g, ''), 10);
    if (!ser || !no || !title || !qn || !q || !c1 || !c2 || !c3 || !(ans >= 1 && ans <= 3)) { errs.push(ln + '行目：空の欄があるか、回・問題番号・正解の番号（1〜3）が数字でない'); return; }
    if (serOrder.indexOf(ser) < 0) serOrder.push(ser);
    const k = ser + '\u0000' + no;
    const e = eps[k] || (eps[k] = { ser, no, title, qs: {} });
    if (e.title !== title) errs.push(ln + '行目：同じ回で完成名がちがう（' + e.title + ' / ' + title + '）');
    if (e.qs[qn]) errs.push(ln + '行目：' + ser + ' 第' + no + '回の問題' + qn + 'が2つある');
    e.qs[qn] = { q, c: [c1, c2, c3], a: ans - 1 };
  });
  const list = Object.values(eps);
  list.forEach((e) => { const n = Object.keys(e.qs).length; if (n !== 5) errs.push(e.ser + ' 第' + e.no + '回：問題が' + n + '問（5問にしてください）'); });
  return { errs, list, serOrder };
}
async function onCsv(file) {
  const rows = parseCsv(await readCsvText(file));
  const pl = planCsv(rows);
  const newSer = pl.serOrder.filter((t) => !st.series.some((s) => s.title === t));
  const upd = pl.list.filter((e) => { const s = st.series.find((x) => x.title === e.ser); return s && st.eps.some((x) => x.sid === s.id && x.no === e.no); }).length;
  let log = 'シリーズ ' + pl.serOrder.length + '（新しく作る ' + newSer.length + '）\n回 ' + pl.list.length + '（新しい ' + (pl.list.length - upd) + '・上書き ' + upd + '）\n問題 ' + pl.list.reduce((n, e) => n + Object.keys(e.qs).length, 0) + '\n';
  pl.serOrder.forEach((t) => { const L = pl.list.filter((e) => e.ser === t).map((e) => e.no).sort((a, b) => a - b); log += '・' + t + '：第' + L[0] + '〜' + L[L.length - 1] + '回（' + L.length + '回）\n'; });
  if (pl.errs.length) log += '\n⚠ 直してからもう一度選んでください：\n' + pl.errs.slice(0, 30).join('\n') + (pl.errs.length > 30 ? '\n…ほか ' + (pl.errs.length - 30) + ' 件' : '');
  st.adm.csv = { plan: pl, log, ok: !pl.errs.length && pl.list.length > 0 };
  admEps();
}
async function csvGo() {
  const pl = st.adm.csv && st.adm.csv.plan;
  if (!pl) return;
  const ops = [];
  let order = st.series.reduce((m, s) => Math.max(m, s.order || 0), 0);
  const sidOf = {};
  pl.serOrder.forEach((t) => {
    let s = st.series.find((x) => x.title === t);
    if (!s) { s = { id: 's' + Date.now().toString(36) + rnd(2), title: t, order: ++order }; st.series.push(s); ops.push(['podSeries', s.id, { title: t, order: s.order, at: FV.serverTimestamp() }, false]); }
    sidOf[t] = s.id;
  });
  pl.list.forEach((e) => {
    const sid = sidOf[e.ser], id = sid + '-' + pad3(e.no), qn = Object.keys(e.qs).map(Number).sort((a, b) => a - b);
    const qs = qn.map((n) => ({ q: e.qs[n].q, c: e.qs[n].c })), a = qn.map((n) => e.qs[n].a);
    const ex = epById(id);
    const doc = { sid, no: e.no, title: e.title, qs, at: FV.serverTimestamp() };
    if (!ex) Object.assign(doc, { pub: false, path: '', dur: 0 });
    ops.push(['podEps', id, doc, true]); ops.push(['podKeys', id, { a }, false]);
    if (ex) Object.assign(ex, { title: e.title, qs }); else st.eps.push(Object.assign({ id, sid, no: e.no, title: e.title, qs, pub: false, path: '', dur: 0 }));
  });
  // 前の回（prev）を、シリーズの中で番号が1つ前の回に付け直す
  Object.values(sidOf).forEach((sid) => {
    const L = epsOf(sid);
    L.forEach((e, i) => { const prev = i ? L[i - 1].id : ''; if (e.prev !== prev) { e.prev = prev; ops.push(['podEps', e.id, { prev }, true]); } });
  });
  try {
    for (let i = 0; i < ops.length; i += 400) {
      const b = db.batch();
      ops.slice(i, i + 400).forEach(([col, id, data, merge]) => b.set(db.collection(col).doc(id), data, merge ? { merge: true } : {}));
      await b.commit();
    }
    toast('取り込みました（' + pl.list.length + '回）');
    st.adm.csv = null;
    await loadAll(); admEps();
  } catch (e) { console.warn('csv', e); toast('取り込めませんでした（' + (e.code || e.message) + '）'); await loadAll(); admEps(); }
}
function audioDur(file) {
  return new Promise((res) => {
    const a = new Audio(), u = URL.createObjectURL(file);
    const done = (d) => { URL.revokeObjectURL(u); res(d); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(isFinite(a.duration) ? Math.round(a.duration) : 0);
    a.onerror = () => done(0);
    setTimeout(() => done(0), 15000);
    a.src = u;
  });
}
async function uploadAudio(eid, file, onSt) {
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
  const old = ep.path;
  await db.collection('podEps').doc(eid).set({ path, dur, pub: true, file: file.name.slice(0, 120), at: FV.serverTimestamp() }, { merge: true });
  Object.assign(ep, { path, dur, pub: true });
  if (old && old !== path) storage.ref(old).delete().catch(() => {});
}
function onAuFiles(files) {
  const all = st.eps.map((e) => ({ e, n: norm(e.title) }));
  st.adm.files = Array.from(files).map((file) => {
    const n = norm(file.name);
    let m = all.find((x) => x.n && x.n === n) || all.find((x) => x.n && n.indexOf(x.n) >= 0);
    return { file, eid: m ? m.e.id : '' };
  });
  admEps();
}
async function auUp() {
  const A = st.adm;
  if (!A.files || A.uploading) return;
  A.uploading = true; admEps();
  let n = 0;
  for (const f of A.files) {
    if (!f.eid || f.done) continue;
    try { await uploadAudio(f.eid, f.file, (p) => { f.st = 'アップロード中 ' + p; }); f.st = '✓ 入れました'; f.done = true; n++; }
    catch (e) { console.warn('up', e); f.st = '✕ 入れられませんでした（' + (e.code || e.message) + '）'; }
    admEps();
  }
  A.uploading = false;
  toast(n + '本 入れました');
  A.files = A.files.filter((f) => !f.done);
  admEps();
}
async function togglePub(eid) {
  const ep = epById(eid);
  if (!ep || !ep.path) return;
  const v = !ep.pub;
  try { await db.collection('podEps').doc(eid).set({ pub: v }, { merge: true }); ep.pub = v; admEps(); }
  catch (e) { toast('変えられませんでした（' + (e.code || e.message) + '）'); }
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
}
function drawPeople() {
  const A = st.adm, qy = norm(A.q || '');
  const L = A.users.filter((u) => !qy || norm((u.name || '') + (u.union || '') + (u.email || '')).indexOf(qy) >= 0)
    .sort((x, y) => (A.acc[y.id] ? 1 : 0) - (A.acc[x.id] ? 1 : 0) || String(x.name || '').localeCompare(String(y.name || ''), 'ja'));
  const n = Object.keys(A.acc).length;
  let html = '<div class="card"><p class="muted" style="margin-top:0">聞ける人：<b style="color:var(--text)">' + n + '人</b>（オーナーはいつでも聞けます）。退会（無効）にした人は、ここに残っていても聞けません。'
    + (st.owner ? '<br>「運ぶ人」は、音声・問題を入れたり、聞ける人を選んだりできる人です（付け外しはオーナーだけ）。' : '') + '</p>'
    + '<input class="fld" id="pq" placeholder="名前・ユニオン・メールで探す" value="' + esc(A.q || '') + '">'
    + '<table class="t"><tr><th>名前</th><th>聞ける</th>' + (st.owner ? '<th>運ぶ人</th>' : '') + '</tr>'
    + L.slice(0, 300).map((u) => {
      const ac = A.acc[u.id], off = u.status === 'disabled', own = OWNERS.indexOf(u.id) >= 0;
      return '<tr><td>' + esc(u.name || '（名前なし）') + (off ? ' <span class="tag">退会</span>' : '') + (own ? ' <span class="tag ok">オーナー</span>' : '') + '<br><span class="muted">' + esc(u.union || '') + '</span></td>'
        + '<td><button class="sw' + (ac || own ? ' on' : '') + '" data-act="acc" data-id="' + esc(u.id) + '" ' + (own || (ac && ac.mgr && !st.owner) ? 'disabled' : '') + ' aria-label="聞ける"></button></td>'
        + (st.owner ? '<td><button class="sw mgr' + (ac && ac.mgr ? ' on' : '') + '" data-act="mgr" data-id="' + esc(u.id) + '" ' + (own ? 'disabled' : '') + ' aria-label="運ぶ人"></button></td>' : '') + '</tr>';
    }).join('') + '</table>' + (L.length > 300 ? '<p class="muted">ほか ' + (L.length - 300) + ' 人（探す欄で絞ってください）</p>' : '') + '</div>';
  $('adm').innerHTML = html;
  const q = $('pq');
  q.addEventListener('input', () => { A.q = q.value; const pos = q.selectionStart; drawPeople(); const q2 = $('pq'); q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { /* なし */ } });
}
async function setAccess(uid, on, mgr) {
  const A = st.adm, u = A.users.find((x) => x.id === uid), ref = db.collection('podAccess').doc(uid);
  try {
    if (on) { const d = { name: (u && u.name) || '', mgr: !!mgr, by: st.user.uid, at: FV.serverTimestamp() }; await ref.set(d); A.acc[uid] = d; }
    else { await ref.delete(); delete A.acc[uid]; }
    drawPeople();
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
    const ser = st.series.map((s) => { const ok = L.filter((d) => d.sid === s.id && d.passedAt).map((d) => (epById(d.eid) || {}).no || 0); return ok.length ? s.title + ' 第' + Math.max(...ok) + '回まで合格' : ''; }).filter(Boolean);
    return { uid, name: (acc[uid] && acc[uid].name) || (st.adm.users && (st.adm.users.find((u) => u.id === uid) || {}).name) || uid.slice(0, 6), heard: L.filter((d) => d.heardAt).length, pass: L.filter((d) => d.passedAt).length, tries: L.reduce((n, d) => n + (d.tries || 0), 0), last, ser };
  }).sort((a, b) => b.pass - a.pass || b.heard - a.heard || b.last - a.last);
  const day = (ms) => { if (!ms) return '—'; const d = new Date(ms); return (d.getMonth() + 1) + '/' + d.getDate(); };
  $('adm').innerHTML = '<div class="card"><p class="muted" style="margin-top:0">全部で ' + st.eps.filter((e) => e.pub).length + ' 回公開中。人ごとの「聞き終わった回」「テストに合格した回」の数です。</p>'
    + '<table class="t"><tr><th>名前</th><th>聞き終わり</th><th>合格</th><th>受けた</th><th>最後</th></tr>'
    + rows.map((r) => '<tr><td>' + esc(r.name) + (r.ser.length ? '<br><span class="muted">' + esc(r.ser.join(' ／ ')) + '</span>' : '') + '</td><td>' + r.heard + '</td><td>' + r.pass + '</td><td>' + r.tries + '</td><td>' + day(r.last) + '</td></tr>').join('')
    + '</table></div>';
}

// ---------- 操作 ----------
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act;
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
  if (act === 'play') { playEp(b.dataset.id, b.dataset.from != null ? Number(b.dataset.from) : undefined); return; }
  if (act === 'toggle') { if (!cur) return; if (au.paused) au.play().catch(() => {}); else au.pause(); return; }
  if (act === 'back') { au.currentTime = Math.max(0, au.currentTime - 15); return; }
  if (act === 'rate') { toggleRates(); return; }
  if (act === 'setrate') { const r = Number(b.dataset.r); au.playbackRate = r; au.defaultPlaybackRate = r; remember('pod-rate', String(r)); toggleRates(false); updatePlayer(); return; }
  if (act === 'test') { startTest(b.dataset.id); return; }
  if (act === 'pick') { st.test.pick[Number(b.dataset.q)] = Number(b.dataset.c); const y = window.scrollY; viewTest(st.test.eid); window.scrollTo(0, y); return; }
  if (act === 'submit') { submitTest(); return; }
  if (act === 'csvgo') { b.disabled = true; csvGo(); return; }
  if (act === 'auup') { auUp(); return; }
  if (act === 'pub') { togglePub(b.dataset.id); return; }
  if (act === 'acc') { const A = st.adm; setAccess(b.dataset.id, !A.acc[b.dataset.id], false); return; }
  if (act === 'mgr') { const A = st.adm, ac = A.acc[b.dataset.id]; setAccess(b.dataset.id, true, !(ac && ac.mgr)); return; }
});
document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.id === 'csv' && t.files[0]) { onCsv(t.files[0]); return; }
  if (t.id === 'aufiles' && t.files.length) { onAuFiles(t.files); return; }
  if (t.dataset && t.dataset.act === 'aupick') { st.adm.files[Number(t.dataset.i)].eid = t.value; return; }
  if (t.dataset && t.dataset.act === 'au1' && t.files[0]) {
    const lab = t.closest('label'); if (lab) lab.firstChild.textContent = 'アップロード中…';
    try { await uploadAudio(t.dataset.id, t.files[0], (p) => { if (lab) lab.firstChild.textContent = p; }); toast('入れました'); }
    catch (e) { console.warn('up1', e); toast('入れられませんでした（' + (e.code || e.message) + '）'); }
    admEps();
  }
});
document.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.target.id === 'li-pass' || ev.target.id === 'li-mail')) document.querySelector('[data-act="login"]').click(); });

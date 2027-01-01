/* 💬 マイブー — 話す練習の相手。NAVIGATOR とは別のアプリ（自分のアイコンでホーム画面に置く。くわしくは docs/myboo.md）
 * ・ログインのアカウントは NAVIGATOR と共通（Firebase プロジェクト hotlist-21865）。NAVIGATOR の画面からは開かない
 * ・使える人＝オーナー、または booAccess/{uid} がある人（ルールと関数の両方で守る）
 * ・Claude と話すのは関数 booTurn（会話）と booTalk（振り返りなど）だけ（鍵はブラウザに置かない）。この画面は「呼ぶ・見せる・消す」だけ
 * ・読むのは開いた時に1回だけ（見張り続ける読み方はしない。読み取りの無料枠を守る）
 *   キャラ一覧 booChars・自分の会話 booThreads（uid で絞る）・覚え書き booMemo/{uid}
 * ・画面：#/（キャラを選ぶ）・#/talk/{cid}（会話）・#/review/{cid}（振り返り）・#/memo（覚えていること）・#/admin（キャラを作る。運ぶ人だけ）
 */
'use strict';
const APP_VER = 'myboo v7';
const OWNERS = ['j2DPDAccCygHmR9i5K3bTvHnH0V2', 'E4WT7EHai5c6WANUgASz42Euu1y1']; // firestore.rules の isOwnerUid と同じ
const ROLES = { partner: '相手役', coach: '指導役', guide: '案内役' };
const TEXT_MAX = 1000;     // functions/boo.js と同じ
// 声（functions/boo-voice.js の VOICES と同じ id）。'' はおまかせ（役ごとに決まった声）
const VOICES = [['', 'おまかせ'], ['google:Aoede', '女性 A'], ['google:Kore', '女性 B'], ['google:Leda', '女性 C'], ['google:Sulafat', '女性 D'], ['google:Charon', '男性 A'], ['google:Puck', '男性 B'], ['google:Orus', '男性 C'], ['google:Algieba', '男性 D']];
const REVIEW_MIN = 2;      // 振り返りに要る、本人の発言の数（functions/boo.js と同じ）

// 手元の確かめ（localhost で ?emu=1）の時だけエミュレータにつなぐ
const EMU = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && /[?&]emu=1/.test(location.search);
firebase.initializeApp({
  apiKey: 'AIzaSyBHLz19p4wsSi043V0hhE-Crjwv6VBKBro',
  authDomain: 'hotlist-21865.firebaseapp.com',
  projectId: EMU ? 'demo-boo' : 'hotlist-21865',
  storageBucket: 'hotlist-21865.firebasestorage.app',
  messagingSenderId: '565556414915',
  appId: '1:565556414915:web:f8c3489260e8d9d6e49576'
});
const auth = firebase.auth(), db = firebase.firestore();
const fns = firebase.app().functions('asia-northeast1');
if (EMU) { auth.useEmulator('http://127.0.0.1:9099'); db.useEmulator('127.0.0.1', 8080); fns.useEmulator('127.0.0.1', 5001); }
const booTalk = fns.httpsCallable('booTalk', { timeout: 120000 });

const st = { user: null, prof: null, owner: false, mgr: false, chars: [], threads: {}, memo: null, loaded: false, busy: false, left: null, review: {}, edit: null };
const $ = (id) => document.getElementById(id);

// ---------- 小物 ----------
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function view(html) { $('app').innerHTML = html; }
function go(h) { if (location.hash === h) render(); else location.hash = h; }
function toast(t) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), 2600); }
function charById(cid) { return st.chars.find((c) => c.id === cid) || null; }
function initial(c) { return esc(String((c && c.name) || '？').trim().charAt(0) || '？'); }
function errText(e) { return (e && e.message) ? e.message : 'うまくいきませんでした。少し待ってからもう一度お試しください'; }
const IC = {
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/><path d="M9 8h5"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19V9"/><path d="M10 19V5"/><path d="M16 19v-7"/><path d="M22 19H2"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>',
  spk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 9a4 4 0 0 1 0 6"/><path d="M19 6.5a8 8 0 0 1 0 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9.5l5 5"/><path d="M22 9.5l-5 5"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/></svg>'
};
function head(title, back, right) {
  return '<header class="hd bar"><a class="ib" href="' + back + '" aria-label="戻る">' + IC.back + '</a><h1>' + title + '</h1>' + (right || '') + '</header>';
}

// ---------- ログイン ----------
function viewLogin(msg) {
  view('<header class="hd"><div class="logo">MYBOO</div></header><main>'
    + '<div class="card"><p class="muted s" style="margin-top:0">NAVIGATOR と同じメールアドレスとパスワードでログインします。</p>'
    + '<label class="l" for="li-mail">メールアドレス</label><input class="fld" id="li-mail" type="email" autocomplete="username" inputmode="email">'
    + '<label class="l" for="li-pass" style="margin-top:14px">パスワード</label><input class="fld" id="li-pass" type="password" autocomplete="current-password">'
    + '<p class="err" id="li-err">' + esc(msg || '') + '</p>'
    + '<button class="btn" data-act="login" style="margin-top:12px">ログイン</button></div></main>');
}
function viewGate(kind) {
  const msg = kind === 'wait'
    ? 'マイブーは、いまは試験中です。<br>使えるようになったら、お知らせします。'
    : 'このアカウントでは使えません。<br>心当たりがない時は、運営に問い合わせてください。';
  view('<header class="hd"><div class="logo">MYBOO</div></header>'
    + '<main><div class="card center"><p>' + msg + '</p><p class="muted s">' + esc(st.user && st.user.email || '') + '</p>'
    + '<button class="btn3" data-act="logout">ログアウト</button></div></main>');
}

auth.onAuthStateChanged(async (u) => {
  st.user = u; st.loaded = false;
  if (!u) { viewLogin(); return; }
  view('<div class="center muted" style="padding:80px 20px">読み込み中…</div>');
  try {
    st.owner = OWNERS.indexOf(u.uid) >= 0;
    const [pf, ac] = await Promise.all([db.collection('users').doc(u.uid).get(), db.collection('booAccess').doc(u.uid).get()]);
    st.prof = pf.exists ? pf.data() : null;
    if (!st.owner && (!st.prof || st.prof.status === 'disabled' || st.prof.status === 'pending')) { viewGate('off'); return; }
    if (!st.owner && !ac.exists) { viewGate('wait'); return; }
    st.mgr = st.owner || !!(ac.exists && ac.data().mgr);
    await loadAll();
    render();
  } catch (e) {
    console.warn('load', e);
    if (e && e.code === 'permission-denied') viewGate('off');
    else view('<main><div class="card center"><p>読み込めませんでした（' + esc(e && (e.code || e.message)) + '）。</p><button class="btn" onclick="location.reload()">もう一度</button></main>');
  }
});

async function loadAll() {
  const uid = st.user.uid;
  const cq = st.mgr ? db.collection('booChars') : db.collection('booChars').where('pub', '==', true);
  const [cs, ts, mm] = await Promise.all([cq.get(), db.collection('booThreads').where('uid', '==', uid).get(), db.collection('booMemo').doc(uid).get()]);
  st.chars = cs.docs.map((d) => Object.assign({ id: d.id }, d.data()))
    .sort((a, b) => (a.order == null ? 999 : a.order) - (b.order == null ? 999 : b.order) || String(a.name).localeCompare(String(b.name), 'ja'));
  st.threads = {};
  ts.docs.forEach((d) => { const t = d.data(); if (t && t.cid) st.threads[t.cid] = Object.assign({ id: d.id }, t); });
  st.memo = mm.exists ? mm.data() : null;
  st.loaded = true;
}

// ---------- 画面 ----------
function render() {
  if (!st.user || !st.loaded) return;
  const h = location.hash || '#/';
  let m;
  if ((m = h.match(/^#\/talk\/(.+)$/))) return viewTalk(decodeURIComponent(m[1]));
  if ((m = h.match(/^#\/review\/(.+)$/))) return viewReview(decodeURIComponent(m[1]));
  if ((m = h.match(/^#\/stage\/(.+)$/)) && st.mgr) return viewStage(decodeURIComponent(m[1]));
  if ((m = h.match(/^#\/script\/(.+)$/)) && st.mgr) return viewScript(decodeURIComponent(m[1]));
  if (h === '#/memo') return viewMemo();
  if ((m = h.match(/^#\/admin\/(.+)$/)) && st.mgr) return viewAdmEdit(decodeURIComponent(m[1]));
  if (h === '#/admin' && st.mgr) return viewAdmin();
  return viewHome();
}
window.addEventListener('hashchange', () => { quiet(); render(); window.scrollTo(0, 0); });

function viewHome() {
  const pub = st.chars.filter((c) => c.pub || st.mgr);
  const cards = pub.map((c) => {
    const t = st.threads[c.id];
    const state = !c.pub ? '準備中（運ぶ人だけに見えています）' : (t && t.msgs && t.msgs.length ? '続きから話せます' : 'まだ話していません');
    return '<a class="card ch" href="#/talk/' + encodeURIComponent(c.id) + '">'
      + '<span class="av r-' + esc(c.role) + '" aria-hidden="true">' + initial(c) + '</span>'
      + '<span style="min-width:0;display:flex;flex-direction:column;gap:4px"><span><span class="nm">' + esc(c.name) + '</span><span class="tag r-' + esc(c.role) + '">' + esc(ROLES[c.role] || '') + '</span></span>'
      + (c.intro ? '<span class="s" style="line-height:1.8">' + esc(c.intro) + '</span>' : '')
      + '<span class="xs muted">' + state + '</span></span></a>';
  }).join('');
  view('<header class="hd"><span style="width:44px;flex:none"></span><div class="logo">MYBOO</div>'
    + '<a class="ib" href="#/memo" aria-label="覚えていること">' + IC.book + '</a></header>'
    + '<main>' + a2hs() + '<div><h2 class="ttl">だれと話す？</h2><p class="muted s" style="margin:4px 0 0">練習の相手を選んでください</p></div>'
    + (cards || '<div class="card center muted">まだ練習の相手がいません。' + (st.mgr ? '<br>右下の「キャラを作る」から足してください。' : '') + '</div>')
    + (st.mgr ? '<a class="btn3" href="#/admin" style="align-self:flex-end;display:inline-flex;align-items:center;gap:6px;text-decoration:none;color:var(--ink)">' + IC.gear.replace('<svg', '<svg style="width:16px;height:16px"') + 'キャラを作る</a>' : '')
    + '<div class="sp"></div><div class="note">練習は作った人物で行います。本物のお客さんの名前や連絡先は入れないでください。会話は練習のために保存されます。声は文字にするために使い、録音は残しません。</div>'
    + '<div class="row" style="justify-content:center;flex-wrap:wrap"><button class="btn3" data-act="nod" aria-pressed="' + nodOn() + '">待つ間の相づち：' + (nodOn() ? 'オン' : 'オフ') + '</button>'
    + (st.mgr ? '<button class="btn3" data-act="region">返事を作る場所：' + REGIONS[region()] + '</button><button class="btn3" data-act="brain">頭：' + BRAINS[brain()] + '</button>' : '') + '</div>'
    + '<p class="center xs muted" style="margin:0">' + esc(st.user.email || '') + ' ・ <button class="btn3" data-act="logout" style="height:32px;font-size:12px">ログアウト</button></p></main>');
}

// iPhone の Safari で開いた時だけ「ホーム画面に追加」の案内（閉じたら出さない）。アプリとして開いている時は出さない
function a2hs() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const app = window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  let seen = false; try { seen = localStorage.getItem('boo_a2hs') === '1'; } catch (e) {}
  if (!ios || app || seen) return '';
  return '<div class="card" id="a2hs" style="background:var(--yel-1);box-shadow:none;border:1px solid var(--line);display:flex;gap:12px;align-items:flex-start">'
    + '<img src="icon-180.png?v=1" alt="" width="44" height="44" style="border-radius:10px;flex:none">'
    + '<div class="s" style="flex:1;line-height:1.8"><b>ホーム画面に置くと、アプリのように開けます</b><br>下の共有ボタン（□に↑）→「ホーム画面に追加」</div>'
    + '<button class="btn3" data-act="a2hsOff" style="height:32px;font-size:12px;flex:none">閉じる</button></div>';
}

function bubbles(msgs) {
  return (msgs || []).map((m) => '<div class="b ' + (m.r === 'a' ? 'a' : 'u') + '">' + esc(m.t) + '</div>').join('');
}
function mineCount(cid) { const t = st.threads[cid]; return t ? (t.msgs || []).filter((m) => m.r === 'u').length : 0; }

function viewTalk(cid) {
  const c = charById(cid);
  if (!c) { view(head('見つかりません', '#/') + '<main><div class="card center muted">そのキャラは見つかりません。</div></main>'); return; }
  const t = st.threads[cid];
  const msgs = (t && t.msgs) || [];
  const memoChip = st.memo && st.memo.text ? '<div class="chip ok">' + IC.check.replace('<svg', '<svg style="width:13px;height:13px;vertical-align:-2px;margin-right:4px"') + '前に話したことを覚えています</div>' : '';
  const hello = msgs.length ? '' : '<div class="chip">' + esc(c.name) + 'に話しかけてみましょう</div>';
  view('<header class="hd bar"><a class="ib" href="#/" aria-label="キャラを選ぶに戻る">' + IC.back + '</a>'
    + '<span class="av sm r-' + esc(c.role) + '" aria-hidden="true">' + initial(c) + '</span>'
    + '<span style="flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.3"><span class="nm" style="font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(c.name) + '</span><span class="xs muted">' + esc(ROLES[c.role] || '') + '</span></span>'
    + '<button class="ib" data-act="voice" id="vcBtn"></button>'
    + '<a class="ib" href="#/memo" aria-label="覚えていること">' + IC.book + '</a></header>'
    + '<div class="log" id="log" aria-live="polite">' + memoChip + hello + bubbles(msgs) + '</div>'
    + '<div class="ft"><div class="row"><button class="btn2" data-act="review" data-cid="' + esc(cid) + '" id="rvBtn"' + (mineCount(cid) < REVIEW_MIN ? ' disabled' : '') + '>' + IC.chart + '振り返りをもらう</button>'
    + (st.mgr && hasScript(c) ? '<a class="btn2" href="#/stage/' + encodeURIComponent(cid) + '" style="text-decoration:none">台本</a>' : '')
    + '<span class="sp"></span><span class="xs muted" id="left">' + (st.left != null ? '今日あと ' + st.left + ' 回' : '') + '</span></div>'
    + '<p class="err" id="talkErr"></p>'
    + '<div class="row" id="recBar" hidden><button class="ib" data-act="recCancel" aria-label="録音をやめる">' + IC.x + '</button>'
    + '<span class="recd" role="status"><i></i><span id="recTxt">録音中</span></span>'
    + '<button class="send" data-act="recSend" data-cid="' + esc(cid) + '" id="recSend" aria-label="話し終わって送る">' + IC.send + '</button></div>'
    + '<div class="row" id="sayRow"><label for="say" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">話しかける</label>'
    + '<textarea class="say" id="say" rows="1" maxlength="' + TEXT_MAX + '" placeholder="話しかける…"></textarea>'
    + '<button class="send" data-act="send" data-cid="' + esc(cid) + '" id="sendBtn" aria-label="送る">' + IC.send + '</button>'
    + '<button class="send" data-act="mic" data-cid="' + esc(cid) + '" id="micBtn" aria-label="声で話す" hidden>' + IC.mic + '</button></div></div>');
  voiceBtn(); sayBtns();
  scrollEnd(); warm(cid);
}
function scrollEnd() { requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight)); }

// ---------- 声（録音と再生は voice.js。文字にする・声にするのは booTalk） ----------
function voiceOn() { try { return localStorage.getItem('boo_voice') === '1'; } catch (e) { return !!st.voice; } }
function setVoice(on) { st.voice = on; try { localStorage.setItem('boo_voice', on ? '1' : '0'); } catch (e) {} if (!on) BooVoice.stopPlay(); voiceBtn(); }
function voiceBtn() {
  const b = $('vcBtn'); if (!b) return; const on = voiceOn();
  b.innerHTML = on ? IC.spk : IC.mute; b.setAttribute('aria-label', '返事を声で聞く'); b.setAttribute('aria-pressed', String(on));
}
// 入力欄が空ならマイク、文字があれば送るボタン（黄色のボタンはいつも1つ）
function sayBtns() {
  const el = $('say'); if (!el) return;
  const mic = BooVoice.supported() && !el.value.trim();
  $('micBtn').hidden = !mic; $('sendBtn').hidden = mic; $('micBtn').disabled = $('sendBtn').disabled = st.busy;
}
function recUi(on, txt) { const b = $('recBar'); if (!b) return; b.hidden = !on; $('sayRow').hidden = on; $('recSend').disabled = false; if (txt) $('recTxt').textContent = txt; }
function quiet() { stageOff(); st.sed = null; clearInterval(st.recT); st.rec = false; BooVoice.cancel(); BooVoice.stopPlay(); }   // 画面を離れる時：マイクも声も止める
document.addEventListener('visibilitychange', () => { if (document.hidden && st.rec) { quiet(); recUi(false); } });

async function micStart(cid) {
  if (st.busy || st.rec) return;
  st.rec = true; $('talkErr').textContent = ''; recUi(true, 'マイクを準備しています…'); $('recSend').disabled = true;
  try {
    const ok = await BooVoice.start(() => micSend(cid));
    if (!ok || !st.rec) return;
    if (!voiceOn()) setVoice(true);          // 声で話したら、返事も声で
    $('recSend').disabled = false; warm(cid);
    const t0 = st.recAt = Date.now();
    const tick = () => { const e = $('recTxt'), n = Math.floor((Date.now() - t0) / 1000); if (e) e.textContent = '録音中 ' + Math.floor(n / 60) + ':' + ('0' + n % 60).slice(-2); };
    tick(); st.recT = setInterval(tick, 500);
  } catch (e) {
    st.rec = false; recUi(false);
    const el = $('talkErr'); if (el) el.textContent = e && e.name === 'NotAllowedError' ? 'マイクが使えません。端末やブラウザの設定で、マイクを許可してください' : 'マイクを使えませんでした。文字では話せます';
  }
}
function micCancel() { quiet(); recUi(false); }
async function micSend(cid) {
  if (!st.rec) return;
  st.rec = false; clearInterval(st.recT);
  st.busy = true; const log = $('log'), t0 = Date.now(), long = t0 - (st.recAt || t0) >= 1000;
  recUi(false); sayBtns(); $('talkErr').textContent = '';
  log.insertAdjacentHTML('beforeend', '<div class="dots u" id="hearing" aria-label="聞き取っています"><i></i><i></i><i></i></div>'); scrollEnd();
  const o = { t0 };
  try {
    const w = await BooVoice.stop(() => { if (log.isConnected && voiceOn()) { o.q = turnQueue(cid, log, o); if (long) nodPlay(cid, o); } });
    if (!w || w.sec < 0.4) throw new Error('短すぎて聞き取れませんでした。話し終わってからボタンを押してください');
    o.audio = w.b64;
  } catch (e) {
    if (o.q) o.q.stop();
    unDots(log); st.busy = false; sayBtns();
    if (log.isConnected) $('talkErr').textContent = errText(e);
    return;
  }
  await turn(cid, log, o);
}

function send(cid) {
  const el = $('say'); if (!el || st.busy) return;
  const text = el.value.trim();
  if (!text) return;
  if (text.length > TEXT_MAX) { $('talkErr').textContent = '長すぎます（' + TEXT_MAX + '字まで）'; return; }
  if (voiceOn()) BooVoice.unlock();          // 押した時に鳴らす準備（iPhone は後からだと鳴らせない）
  el.value = ''; el.style.height = 'auto';
  const log = $('log'), o = { t0: Date.now(), text };
  st.busy = true; $('talkErr').textContent = ''; sayBtns(); BooVoice.stopPlay();
  if (voiceOn()) o.q = turnQueue(cid, log, o);
  heardUi(log, text);
  return turn(cid, log, o);
}
function unDots(log) { ['#hearing', '#dots'].forEach((q) => { const d = log.querySelector(q); if (d) d.remove(); }); }
function heardUi(log, text) {
  unDots(log);
  log.insertAdjacentHTML('beforeend', '<div class="b u">' + esc(text) + '</div><div class="dots" id="dots" aria-label="返事を考えています"><i></i><i></i><i></i></div>');
  if (log.isConnected) scrollEnd();
}

// ---------- 1往復をまとめて（関数 booTurn。できた分から届く。docs/myboo.md「速く返す」） ----------
const REGIONS = { 'us-central1': 'アメリカ', 'asia-northeast1': '東京' };
function region() { let r = ''; try { r = localStorage.getItem('boo_region') || ''; } catch (e) {} return st.mgr && REGIONS[r] ? r : 'us-central1'; }
// 会話の頭（functions/boo-core.js の BRAINS と同じ）。運ぶ人だけが選べる
const BRAINS = { usual: 'いつもの', fast: '速いモード（料金2倍）', light: '軽いモデル' };
function brain() { let b = ''; try { b = localStorage.getItem('boo_brain') || ''; } catch (e) {} return st.mgr && Object.prototype.hasOwnProperty.call(BRAINS, b) ? b : 'usual'; }
function turnUrl() { return EMU ? 'http://127.0.0.1:5001/demo-boo/' + region() + '/booTurn' : 'https://' + region() + '-hotlist-21865.cloudfunctions.net/booTurn'; }
// 1行に1つの JSON を、届いた順に on へ渡す。関数までたどり着けなかった時は e.away が立つ
async function stream(data, on) {
  const token = await st.user.getIdToken();
  const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 120000);
  try {
    let res;
    try { res = await fetch(turnUrl(), { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify(Object.assign({ token }, data)), signal: ac.signal }); }
    catch (e) { e.away = !ac.signal.aborted; throw e; }
    if (res.status === 404) { const e = new Error('まだ使えません'); e.away = true; throw e; }
    const rd = res.body.getReader(), td = new TextDecoder(); let buf = '';
    const line = (s) => {
      if (!s.trim()) return;
      let m; try { m = JSON.parse(s); } catch (e) { throw new Error(CUT); }
      if (m.k === 'err') { const e = new Error(m.message); e.told = true; throw e; }
      on(m);
    };
    for (;;) {
      const { done, value } = await rd.read();
      buf += done ? td.decode() : td.decode(value, { stream: true });
      let i; while ((i = buf.indexOf('\n')) >= 0) { const s = buf.slice(0, i); buf = buf.slice(i + 1); line(s); }
      if (done) { line(buf); return; }
    }
  } finally { clearTimeout(tm); }
}
const CUT = '通信が途中で切れました。もう一度送ってください';

// o = { t0: 押した時刻, audio | text, q: 声の列, nod: 流した相づちの番号 }
async function turn(cid, log, o) {
  const here = () => log.isConnected;
  let b = null, r = null, text = o.text || '', got = false; const audio = []; o.list = audio;
  const say = (t, all) => {
    if (!b) { unDots(log); b = document.createElement('div'); b.className = 'b a'; log.appendChild(b); o.b = b; }
    b.textContent = all ? t : b.textContent + t; if (here()) scrollEnd();
  };
  const data = { cid, voice: !!o.q };
  if (o.audio) data.audio = o.audio; else data.text = o.text;
  if (o.nod != null) data.nod = o.nod;
  o.brain = brain(); if (o.brain !== 'usual') data.brain = o.brain;
  try {
    await stream(data, (m) => {
      got = true;
      if (m.k === 'heard') { text = m.text; heardUi(log, text); }
      else if (m.k === 't') say(m.d);
      else if (m.k === 'a') { audio[m.i] = m.a; if (o.q) o.q.add(m.i, m.a); }
      else if (m.k === 'done') r = m;
    });
    if (!r) throw new Error(CUT);
  } catch (e) {
    if (e.away && !got) { if (o.q) o.q.stop(); return turnOld(cid, log, o); }     // 関数がまだ無い時は、前の呼び方で
    console.warn('turn', e);
    if (o.q) o.q.stop();
    unDots(log); st.busy = false; sayBtns();
    if (here()) { $('talkErr').textContent = e.told ? e.message : CUT; if (!b && text && !$('say').value) { $('say').value = text; sayBtns(); } }
    return;
  }
  turnDone(cid, text, r); say(r.reply, true); st.busy = false; sayBtns();
  if (o.q) o.q.finish(r.parts);
  if (r.memoDue) memoLater(cid);
  if (!here()) return;
  $('left').textContent = '今日あと ' + r.left + ' 回';
  $('rvBtn').disabled = mineCount(cid) < REVIEW_MIN;
  if (r.voiceErr && o.q) $('talkErr').textContent = r.voiceErr;
  o.ms = r.ms || {}; speedLine(log, o);
  scrollEnd();
}
function turnDone(cid, text, r) {
  const now = Date.now(), t = st.threads[cid] || { id: st.user.uid + '_' + cid, uid: st.user.uid, cid, msgs: [] };
  t.msgs = (t.msgs || []).concat([{ r: 'u', t: text, at: now }, { r: 'a', t: r.reply, at: now }]).slice(-40);
  st.threads[cid] = t; st.left = r.left;
}
function memoLater(cid) { booTalk({ op: 'memo', cid }).then((m) => { if (m.data && m.data.memo) st.memo = { text: m.data.memo }; }).catch(() => {}); }
// 運ぶ人に、かかった時間を出す（押してから声が出るまで。中身は関数の中の時刻）
function speedLine(log, o) {
  if (!st.mgr || !o.ms || (o.q && !o.first) || o.shown) return;
  o.shown = true; const m = o.ms, s = (x) => (Math.max(0, x) / 1000).toFixed(1) + '秒';
  const sum = o.first ? '声まで ' + s(o.first - o.t0) : '返事まで ' + s(Date.now() - o.t0);
  log.insertAdjacentHTML('beforeend', '<div class="xs muted spd">' + sum + '（読む ' + s(m.read) + (o.audio ? ' ・ 聞き取り ' + s(m.hear - m.read) : '') + (m.first ? ' ・ 考える ' + s(m.first - m.hear) : '') + (m.voice ? ' ・ 声 ' + s(m.voice - m.first) : '') + '）' + REGIONS[region()] + ' ・ ' + BRAINS[o.brain].replace(/（.*/, '') + '</div>');
  if (log.isConnected) scrollEnd();
}
// 声の列を用意する。返事の声が鳴り始めたら「止める」を出す
function turnQueue(cid, log, o) {
  let btn = null; const lab = (on) => { if (btn) againLabel(btn, on); };
  return BooVoice.queue({
    start: (wait) => { o.first = Date.now() + wait * 1000; if (!log.isConnected || !o.b) return; btn = againBtn(log, () => o.list.filter(Boolean)); lab(true); speedLine(log, o); },
    end: () => lab(false),
    fail: () => { lab(false); if (log.isConnected) $('talkErr').textContent = '音が出ていません。「もう一度聞く」を押してください'; }
  });
}
// 相づち：声は端末に覚えておき、押したらすぐ流す（待つ間の間をうめる）
function nodOn() { try { return localStorage.getItem('boo_nod') !== '0'; } catch (e) { return true; } }
const nodKey = (c) => 'boo_nods_' + (c.voice || c.role);
function nods(cid) { try { const a = JSON.parse(localStorage.getItem(nodKey(charById(cid)))); return Array.isArray(a) && a.length ? a : null; } catch (e) { return null; } }
function nodPlay(cid, o) {
  const a = nodOn() && nods(cid); if (!a || !o.q) return;
  let i = Math.floor(Math.random() * a.length); if (i === st.nod) i = (i + 1) % a.length;   // 同じ相づちを続けない
  st.nod = o.nod = i; o.q.lead(a[i]);
}
// 関数を起こしておく（久しぶりの1回目が遅くならないように）。相づちの声が無ければもらう
async function warm(cid) {
  const c = charById(cid); if (!c || !BooVoice.supported()) return;
  const want = voiceOn() && nodOn() && !nods(cid), now = Date.now();
  if (!want && st.warmAt && now - st.warmAt < 60000) return;
  if (st.warming) return;
  st.warming = true; st.warmAt = now;
  try { await stream({ warm: true, cid, nods: want }, (m) => { if (m.nods) { try { localStorage.setItem(nodKey(c), JSON.stringify(m.nods)); } catch (e) {} } }); } catch (e) { console.warn('warm', e); }
  st.warming = false;
}

// 前の呼び方（聞く・考える・声を別々に）。booTurn にたどり着けない時だけ使う
async function turnOld(cid, log, o) {
  const here = () => log.isConnected, t0 = Date.now(); let text = o.text || '', r = null;
  try {
    if (o.audio) { text = ((await booTalk({ op: 'hear', cid, audio: o.audio })).data || {}).text || ''; heardUi(log, text); }
    r = (await booTalk({ op: 'talk', cid, text, later: true })).data || {};
    turnDone(cid, text, r);
    if (r.memo) st.memo = { text: r.memo };
  } catch (e) { if (here()) { $('talkErr').textContent = errText(e); if (text) $('say').value = text; } }
  unDots(log); st.busy = false; sayBtns();
  if (!r) return;
  if (r.memoDue) memoLater(cid);
  if (!here()) return;
  log.insertAdjacentHTML('beforeend', '<div class="b a">' + esc(r.reply) + '</div>');
  $('left').textContent = '今日あと ' + r.left + ' 回';
  $('rvBtn').disabled = mineCount(cid) < REVIEW_MIN;
  scrollEnd();
  if (!voiceOn()) return;
  const n = st.turnNo = (st.turnNo || 0) + 1;
  try {
    const a = ((await booTalk({ op: 'speak', cid })).data || {}).audio || [];
    if (!here() || st.turnNo !== n || st.rec || st.busy || !voiceOn() || !a.length) return;
    if (st.mgr) log.insertAdjacentHTML('beforeend', '<div class="xs muted spd">声まで ' + ((Date.now() - t0) / 1000).toFixed(1) + '秒（前の呼び方）</div>');
    againBtn(log, () => a).click();
    scrollEnd();
  } catch (e) { if (here()) $('talkErr').textContent = '声を出せませんでした（' + errText(e) + '）'; }
}
// 最後の返事に「もう一度聞く／止める」を付ける
function againLabel(btn, on) { btn.innerHTML = (on ? IC.x : IC.spk) + (on ? '止める' : 'もう一度聞く'); }
function againBtn(log, list) {
  const btn = document.createElement('button'); btn.className = 'again'; btn.type = 'button'; againLabel(btn, false);
  btn.addEventListener('click', async () => {
    if (BooVoice.isPlaying()) { BooVoice.stopPlay(); return; }
    BooVoice.unlock(); againLabel(btn, true); try { await BooVoice.play(list()); } catch (e) { console.warn('play', e); } againLabel(btn, false);
  });
  log.querySelectorAll('.again').forEach((x) => x.remove());
  const all = log.querySelectorAll('.b.a'), b = all[all.length - 1];
  if (b) b.insertAdjacentElement('afterend', btn);
  return btn;
}
async function sampleVoice(btn) {
  BooVoice.unlock(); btn.disabled = true; $('a-err').textContent = '';
  try {
    const r = (await booTalk({ op: 'sample', voice: $('a-voice').value, role: st.edit.role })).data || {};
    if (btn.isConnected) BooVoice.play(r.audio).catch(() => {});
  } catch (e) { if (btn.isConnected) $('a-err').textContent = errText(e); }
  btn.disabled = false;
}

// ---------- 台本モード（漫才など、決まったセリフを押した瞬間に声で出す。運ぶ人だけ） ----------
// 台本は設定文の【セリフ】の後（script.js）。マイブーの声は最初に全部作り、端末に覚えておく（本番中は通信しない）
function hasScript(c) { return ((c && c.prompt) || '').indexOf(BooScript.MARK) >= 0; }
const stageKey = (c, rows) => JSON.stringify([st.user.uid, c.voice || '', c.role, rows.map((r) => r.boo).filter(Boolean)]);   // カンペだけ直した時は、声を作り直さない
const VOICE_KEY = 'boo_script_';
function voiceDrop(but) { try { Object.keys(localStorage).forEach((k) => { if (k.indexOf('boo_script') === 0 && k !== but) localStorage.removeItem(k); }); } catch (e) {} }
function voiceKeep(k, o) {
  const v = JSON.stringify(o);
  try { localStorage.setItem(k, v); } catch (e) { voiceDrop(k); try { localStorage.setItem(k, v); } catch (e2) { console.warn('script cache', e2); } }   // いっぱいなら、ほかの台本の声を捨てる
}
function stageOff() { const s = st.stage; st.stage = null; if (s) BooVoice.free(s.clips); if (s && s.lock) { try { s.lock.release().catch(() => {}); } catch (e) {} } }
async function stageAwake(s) { try { const l = await navigator.wakeLock.request('screen'); if (st.stage === s) s.lock = l; else l.release(); } catch (e) {} }   // 本番中に画面が消えないように
document.addEventListener('visibilitychange', () => { if (!document.hidden && st.stage) stageAwake(st.stage); });

function viewStage(cid) {
  const c = charById(cid);
  if (!c || !hasScript(c)) { go('#/'); return; }
  const id = encodeURIComponent(cid), rows = BooScript.parse(c.prompt).rows;
  const s = st.stage = { cid, i: 0, rows, n: rows.filter((r) => r.boo).length, clips: [], on: false };
  view(head('台本モード', '#/talk/' + id, '<a class="btn3 lnk" href="#/script/' + id + '">台本を直す</a>') + '<main class="stage"><div class="card cue">'
    + '<div class="xs muted" id="sgNo"></div><p class="pv" id="sgPv"></p>'
    + '<div class="who">自分</div><p class="me" id="sgMe"></p><div class="who">マイブー</div><p class="nx" id="sgTx"></p></div>'
    + '<button class="go" data-act="sgGo" id="sgGo" disabled>声を準備中</button>'
    + '<div class="trio"><button class="btn3" data-act="sgBack">← 戻る</button><button class="btn3" data-act="sgAgain">もう一度</button><button class="btn3" data-act="sgSkip">読まずに次へ →</button></div>'
    + '<button class="btn3 top" data-act="sgTop">最初から</button><p class="err" id="sgErr"></p></main>');
  stageShow(s); stageAwake(s); stageLoad(s, c);
}
async function stageLoad(s, c) {
  const key = stageKey(c, s.rows), slot = VOICE_KEY + c.id; let lines = null;
  try { const o = JSON.parse(localStorage.getItem(slot) || 'null'); if (o && o.key === key) lines = o.lines; } catch (e) {}
  try {
    if (!lines) {
      lines = ((await booTalk({ op: 'script', cid: c.id })).data || {}).lines || [];
      if (lines.length !== s.n) throw new Error('台本と声の数が合いません。「台本を直す」で保存し直してください');
      voiceKeep(slot, { key, lines });
    }
    const clips = await BooVoice.load(lines.map((l) => l.audio));
    if (st.stage !== s) { BooVoice.free(clips); return; }
    s.clips = clips; stageShow(s); BooVoice.cue(clips[s.i]);
  } catch (e) { if (st.stage === s) $('sgErr').textContent = '声を用意できませんでした（' + errText(e) + '）'; }
}
// 上から「いま流れた言葉・自分のカンペ・マイブーの次の言葉」。話し始めたら、すぐ次のカンペを出す
function stageShow(s) {
  const n = s.n, end = s.i >= n, on = s.on, r = s.rows[s.i] || { me: '', boo: '' };
  $('sgNo').textContent = on ? 'いま ' + s.i + ' / ' + n : (end ? 'おしまい' : '次 ' + (s.i + 1) + ' / ' + n);
  $('sgPv').textContent = s.i ? s.rows[s.i - 1].boo : ''; $('sgPv').classList.toggle('on', on);
  $('sgMe').textContent = r.me || (end ? 'おつかれさまでした' : '（カンペなし）'); $('sgMe').classList.toggle('muted', !r.me);
  $('sgTx').textContent = r.boo || '（ここで終わり）';
  const b = $('sgGo'); b.disabled = !s.clips.length || (end && !on); b.classList.toggle('on', on);
  b.textContent = !s.clips.length ? '声を準備中' : on ? '話しています' : (end ? 'おしまい' : '次のセリフ');
}
// i 番目を流す。話している間に続けて押しても進まない（2度押しでセリフが飛ばないように）
// 鳴らなかった時は進めない：画面に出し、もう一度押せば同じセリフから
function stagePlay(i, force) {
  const s = st.stage; if (!s || !s.clips[i] || (!force && s.on && BooVoice.left() > 0.15)) return;
  s.i = i + 1; s.on = true; $('sgErr').textContent = '';
  BooVoice.fire(s.clips[i], {
    end: () => { if (st.stage === s) { s.on = false; stageShow(s); } },
    fail: () => { if (st.stage === s) { s.on = false; s.i = i; stageShow(s); $('sgErr').textContent = '音が出ませんでした。もう一度押してください'; } }
  });
  BooVoice.cue(s.clips[i + 1]);
  stageShow(s);
}
// 声を出さずに動く（戻る・読まずに次へ・最初から）。流れている声は止める
function stageMove(i) { const s = st.stage; if (!s) return; BooVoice.stopPlay(); s.on = false; s.i = Math.min(s.n, Math.max(0, i)); BooVoice.cue(s.clips[s.i]); stageShow(s); }
function stageSkip() { const s = st.stage; if (s) stageMove(s.on ? s.i : s.i + 1); }   // 話している間に押したら、その声を止めて次へ

// ---------- 台本を作る・直す（運ぶ人だけ） ----------
const NEW_BASE = 'あなたは「マイブー」です。相方と、台本のあるかけ合いをしています。\n\n【決まり】\n・下の番号つきのセリフを、1番から順番に、1回の返事で1つだけ、そのまま言う。\n・「相方：」の行は相手が言う言葉なので、言わない。\n・番号、説明、記号、絵文字は付けない。';
function viewScript(cid) {
  const c = cid === 'new' ? { name: '', role: 'partner', prompt: '' } : charById(cid);
  if (!c) { go('#/admin'); return; }
  const p = BooScript.parse(c.prompt || '');
  if (cid === 'new') p.base = NEW_BASE;
  st.edit = { id: cid === 'new' ? null : cid, role: c.role || 'partner' };
  st.sed = { c, p, rows: p.rows.length ? p.rows : [{ me: '', boo: '' }], dirty: false };
  view(head(cid === 'new' ? '新しい台本' : '台本を直す', cid === 'new' ? '#/admin' : (hasScript(c) ? '#/stage/' : '#/admin/') + encodeURIComponent(cid)) + '<main class="sed">'
    + '<div><label class="l" for="s-name">名前</label><input class="fld" id="s-name" maxlength="40" value="' + esc(c.name || '') + '"></div>'
    + '<div><label class="l" for="a-voice">マイブーの声</label><div class="row"><select class="fld" id="a-voice" style="flex:1;min-width:0">' + VOICES.map((v) => '<option value="' + v[0] + '"' + ((c.voice || '') === v[0] ? ' selected' : '') + '>' + v[1] + '</option>').join('') + '</select>'
    + '<button class="btn2" data-act="sample" type="button" style="flex:none">' + IC.spk + '試し聞き</button></div></div>'
    + '<details class="card"><summary>まとめて貼り付ける</summary><p class="xs muted">「北斗：〜」「ブー：〜」の形で貼ると、自分のカンペとマイブーのセリフに分けます。今の台本と入れ替わります。</p>'
    + '<textarea class="fld" id="s-paste" rows="6" placeholder="北斗：どうもー！&#10;ブー：マイブーです。"></textarea><button class="btn2" data-act="sdPaste" type="button">この台本に入れ替える</button></details>'
    + '<div id="s-rows"></div><button class="btn3" data-act="sdAdd" data-i="-1" type="button">＋ 最後に足す</button>'
    + '<div class="bar2"><p class="err" id="a-err"></p><button class="btn" data-act="sdSave">保存</button></div></main>');
  sedDraw();
}
function sedDraw() {
  const R = st.sed.rows; let n = 0;
  $('s-rows').innerHTML = R.map((r, i) => '<div class="card sr"><div class="sh"><b>' + (++n) + '</b><span class="sp"></span>'
    + '<button class="btn3" type="button" data-act="sdUp" data-i="' + i + '" aria-label="上へ"' + (i ? '' : ' disabled') + '>↑</button><button class="btn3" type="button" data-act="sdDown" data-i="' + i + '" aria-label="下へ"' + (i < R.length - 1 ? '' : ' disabled') + '>↓</button>'
    + '<button class="btn3" type="button" data-act="sdDel" data-i="' + i + '">消す</button></div>'
    + '<label class="l" for="me' + i + '">自分（カンペ）</label><textarea class="fld" id="me' + i + '" data-k="me" data-i="' + i + '" rows="2">' + esc(r.me) + '</textarea>'
    + '<label class="l" for="bo' + i + '">マイブー（声が出る）</label><textarea class="fld bo" id="bo' + i + '" data-k="boo" data-i="' + i + '" rows="2" maxlength="200">' + esc(r.boo) + '</textarea>'
    + '<button class="btn3 ins" type="button" data-act="sdAdd" data-i="' + i + '">＋ この下に足す</button></div>').join('');
  document.querySelectorAll('#s-rows textarea').forEach(grow);
}
function grow(t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }
function sedDo(act, i) {
  const e = st.sed, R = e && e.rows; if (!e) return;
  let at = -1;
  if (act === 'sdAdd') { at = i < 0 ? R.length : i + 1; R.splice(at, 0, { me: '', boo: '' }); }
  else if (act === 'sdDel') { const r = R[i]; if ((r.me || r.boo) && !confirm((i + 1) + '番の「自分」と「マイブー」を消します。よいですか？')) return; R.splice(i, 1); if (!R.length) R.push({ me: '', boo: '' }); }
  else if (act === 'sdUp' && i > 0) R.splice(i - 1, 0, R.splice(i, 1)[0]);
  else if (act === 'sdDown' && i < R.length - 1) R.splice(i + 1, 0, R.splice(i, 1)[0]);
  else if (act === 'sdPaste') {
    const rows = BooScript.paste($('s-paste').value);
    if (!rows.some((r) => r.boo)) { toast('「ブー：」の行が見つかりません'); return; }
    if (R.some((r) => r.me || r.boo) && !confirm('今の台本を、貼り付けたものに入れ替えます。よいですか？')) return;
    e.rows = rows; $('s-paste').value = ''; toast('入れ替えました。よければ「保存」を押してください');
  }
  e.dirty = true; sedDraw();
  if (at >= 0) $('me' + at).focus();
}
async function sedSave(btn) {
  const e = st.sed, c = e.c, name = $('s-name').value.trim(), prompt = BooScript.build(e.p, e.rows);
  const bad = name ? BooScript.check(e.rows, prompt) : '名前を入れてください';
  $('a-err').textContent = bad; if (bad) return;
  const d = { name, role: c.role || 'partner', intro: c.intro || '', prompt, rubric: c.rubric || '', pub: !!c.pub, by: st.user.uid, at: firebase.firestore.FieldValue.serverTimestamp() };
  if ($('a-voice').value) d.voice = $('a-voice').value;
  if (c.order != null) d.order = c.order;
  btn.disabled = true;
  try { const id = await putChar(st.edit.id, d); e.dirty = false; toast('保存しました'); if (st.sed === e) go('#/stage/' + encodeURIComponent(id)); }
  catch (x) { if (btn.isConnected) { $('a-err').textContent = errText(x); btn.disabled = false; } }
}
// 保存していない直しがある時に、うっかり離れない
document.addEventListener('click', (ev) => { const a = ev.target.closest('a[href]'); if (a && st.sed && st.sed.dirty && !confirm('まだ保存していません。直した所を捨てて戻りますか？')) { ev.preventDefault(); ev.stopPropagation(); } }, true);
window.addEventListener('beforeunload', (ev) => { if (st.sed && st.sed.dirty) { ev.preventDefault(); ev.returnValue = ''; } });

function viewReview(cid) {
  const c = charById(cid);
  const r = st.review[cid];
  if (!c) { go('#/'); return; }
  if (!r) {
    view(head('振り返り', '#/talk/' + encodeURIComponent(cid)) + '<main><div class="card center muted" style="padding:40px 18px">振り返りを作っています…<br><span class="xs">少し時間がかかります</span></div></main>');
    return;
  }
  const list = (a) => '<ol>' + (a || []).map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol>';
  view(head('振り返り', '#/talk/' + encodeURIComponent(cid)) + '<main>'
    + '<section class="card" style="border-radius:28px;padding:22px"><div class="xs muted">' + esc(c.name) + ' ・ ' + mineCount(cid) + '往復</div>'
    + '<h2 style="margin:6px 0 0;font-family:var(--hd);font-size:20px;line-height:1.5;letter-spacing:.04em">' + esc(r.summary) + '</h2></section>'
    + '<section class="card sec"><h2 style="color:var(--sub-t)"><span class="dotc" style="background:var(--sub)">' + IC.check + '</span>良かった所</h2>' + list(r.good) + '</section>'
    + '<section class="card sec"><h2 style="color:var(--accent)"><span class="dotc" style="background:var(--accent-1);color:var(--accent)">' + IC.pen + '</span>直す所</h2>' + list(r.fix) + '</section>'
    + '<section class="card sec"><h2><span class="dotc" style="background:var(--yel-1);border:1px solid var(--line)">' + IC.next + '</span>次の練習</h2>' + list(r.next) + '</section>'
    + '<div class="sp"></div><a class="btn" href="#/talk/' + encodeURIComponent(cid) + '">もう一度練習する</a></main>');
}
async function review(cid) {
  if (st.busy || st.rec) return;
  st.busy = true; delete st.review[cid];
  go('#/review/' + encodeURIComponent(cid));
  try {
    const r = (await booTalk({ op: 'review', cid })).data || {};
    st.review[cid] = r; st.left = r.left;
    if (location.hash === '#/review/' + encodeURIComponent(cid)) render();
  } catch (e) {
    toast(errText(e));
    go('#/talk/' + encodeURIComponent(cid));
  } finally { st.busy = false; }
}

function viewMemo() {
  const rows = st.chars.filter((c) => st.threads[c.id]).map((c) => {
    const n = (st.threads[c.id].msgs || []).length;
    return '<div class="li"><div style="display:flex;flex-direction:column;line-height:1.5"><span style="font-weight:500">' + esc(c.name) + '</span><span class="xs muted">' + n + ' 件（最近の 40 件まで残ります）</span></div>'
      + '<button class="btn3" data-act="delThread" data-cid="' + esc(c.id) + '">消す</button></div>';
  }).join('');
  view(head('覚えていること', '#/') + '<main>'
    + '<p class="muted s" style="margin:0">会話の中から、マイブーが覚えたことです。次の会話で使います。見られるのはあなただけです。</p>'
    + '<section class="card">' + (st.memo && st.memo.text ? '<div class="memo">' + esc(st.memo.text) + '</div>' : '<p class="muted s" style="margin:0">まだ覚えていることはありません。何回か話すと、ここに出てきます。</p>') + '</section>'
    + '<section><h2 style="margin:0 0 8px;font-family:var(--hd);font-size:15px;letter-spacing:.06em">会話の記録</h2>'
    + '<div class="card" style="padding:6px 18px">' + (rows || '<p class="muted s">まだありません</p>') + '</div></section>'
    + '<div class="sp"></div>'
    + ((st.memo || rows) ? '<button class="btnd" data-act="delAll">' + IC.trash + '覚えていることをすべて消す</button><p class="center xs muted" style="margin:0">消したものは元に戻せません</p>' : '')
    + '</main>');
}
async function delThread(cid) {
  const t = st.threads[cid]; if (!t) return;
  if (!confirm('この相手との会話の記録を消します。よいですか？')) return;
  try { await db.collection('booThreads').doc(t.id).delete(); delete st.threads[cid]; toast('消しました'); render(); } catch (e) { toast(errText(e)); }
}
async function delAll() {
  if (!confirm('覚えていることと、すべての会話の記録を消します。元に戻せません。よいですか？')) return;
  try {
    await Promise.all([db.collection('booMemo').doc(st.user.uid).delete()].concat(Object.keys(st.threads).map((k) => db.collection('booThreads').doc(st.threads[k].id).delete())));
    st.memo = null; st.threads = {}; toast('すべて消しました'); render();
  } catch (e) { toast(errText(e)); }
}

// ---------- キャラを作る（運ぶ人だけ） ----------
function viewAdmin() {
  const rows = st.chars.map((c) => '<div class="li"><div style="display:flex;align-items:center;gap:12px;min-width:0"><span class="av sm r-' + esc(c.role) + '" aria-hidden="true">' + initial(c) + '</span>'
    + '<span style="display:flex;flex-direction:column;line-height:1.5;min-width:0"><span style="font-weight:500">' + esc(c.name) + '</span><span class="xs muted">' + esc(ROLES[c.role] || '') + ' ・ ' + (c.pub ? 'みんなに見せる' : '準備中') + '</span></span></div>'
    + '<a class="btn3" href="#/admin/' + encodeURIComponent(c.id) + '" style="display:inline-flex;align-items:center;text-decoration:none;color:var(--ink)">直す</a></div>').join('');
  view(head('キャラを作る', '#/', '<span class="tag" style="background:var(--ink);color:var(--bg)">管理</span>') + '<main>'
    + '<div class="card" style="padding:6px 18px">' + (rows || '<p class="muted s">まだありません</p>') + '</div>'
    + '<div class="sp"></div><a class="btn" href="#/admin/new">新しいキャラを作る</a><a class="btn2" style="justify-content:center;text-decoration:none" href="#/script/new">新しい台本を作る</a>'
    + '<p class="xs muted center" style="margin:0">使える人を足すのは、いまは Firebase コンソールの booAccess から（docs/myboo.md）</p></main>');
}
function viewAdmEdit(cid) {
  const c = cid === 'new' ? { role: 'partner', pub: false } : charById(cid);
  if (!c) { go('#/admin'); return; }
  st.edit = { id: cid === 'new' ? null : cid, role: c.role || 'partner' };
  const seg = Object.keys(ROLES).map((k) => '<button type="button" data-act="role" data-role="' + k + '" aria-pressed="' + (st.edit.role === k) + '">' + ROLES[k] + '</button>').join('');
  view(head(cid === 'new' ? '新しいキャラ' : 'キャラを直す', '#/admin', '<span class="tag" style="background:var(--ink);color:var(--bg)">管理</span>') + '<main style="gap:18px">'
    + '<div><label class="l" for="a-name">名前</label><input class="fld" id="a-name" maxlength="40" value="' + esc(c.name || '') + '"></div>'
    + '<fieldset style="margin:0;padding:0;border:0"><legend class="l" style="font-weight:500;font-size:13px;margin-bottom:6px">役</legend><div class="seg" id="a-role">' + seg + '</div></fieldset>'
    + '<div><label class="l" for="a-intro">ひとこと紹介</label><textarea class="fld" id="a-intro" rows="2" maxlength="120">' + esc(c.intro || '') + '</textarea></div>'
    + '<div><label class="l" for="a-prompt">設定文（どんな人として話すか）</label><textarea class="fld" id="a-prompt" rows="7" maxlength="8000">' + esc(c.prompt || '') + '</textarea>'
    + '<p class="xs muted" style="margin:6px 0 0">8000字まで ・ アプリの中にだけ保存し、コードには入りません</p></div>'
    + '<div><label class="l" for="a-rubric">振り返りで見る所</label><textarea class="fld" id="a-rubric" rows="3" maxlength="2000">' + esc(c.rubric || '') + '</textarea></div>'
    + '<div><label class="l" for="a-voice">声</label><div class="row"><select class="fld" id="a-voice" style="flex:1;min-width:0">' + VOICES.map((v) => '<option value="' + v[0] + '"' + ((c.voice || '') === v[0] ? ' selected' : '') + '>' + v[1] + '</option>').join('') + '</select>'
    + '<button class="btn2" data-act="sample" type="button" style="flex:none">' + IC.spk + '試し聞き</button></div></div>'
    + '<div><label class="l" for="a-order">並び順（小さいほど上）</label><input class="fld" id="a-order" type="number" inputmode="numeric" value="' + esc(c.order == null ? '' : c.order) + '"></div>'
    + '<label class="tgl"><span style="display:flex;flex-direction:column;line-height:1.5"><span style="font-weight:500">みんなに見せる</span><span class="xs muted">オフの間は運ぶ人だけが試せます</span></span><input type="checkbox" id="a-pub"' + (c.pub ? ' checked' : '') + '></label>'
    + '<p class="err" id="a-err"></p>'
    + '<button class="btn" data-act="saveChar">保存</button>'
    + (cid !== 'new' ? '<button class="btn3" data-act="delChar" style="align-self:center;color:var(--danger)">このキャラを消す</button>' : '')
    + '</main>');
}
async function putChar(id, d) {
  const col = db.collection('booChars'), ref = id ? col.doc(id) : col.doc();
  await ref.set(d);
  st.chars = st.chars.filter((x) => x.id !== ref.id).concat([Object.assign({ id: ref.id }, d, { at: Date.now() })])
    .sort((a, b) => (a.order == null ? 999 : a.order) - (b.order == null ? 999 : b.order) || String(a.name).localeCompare(String(b.name), 'ja'));
  return ref.id;
}
async function saveChar() {
  const name = $('a-name').value.trim(), prompt = $('a-prompt').value.trim();
  const orderRaw = $('a-order').value.trim();
  if (!name) { $('a-err').textContent = '名前を入れてください'; return; }
  if (!prompt) { $('a-err').textContent = '設定文を入れてください'; return; }
  const d = {
    name, role: st.edit.role, intro: $('a-intro').value.trim(), prompt, rubric: $('a-rubric').value.trim(),
    pub: $('a-pub').checked, by: st.user.uid, at: firebase.firestore.FieldValue.serverTimestamp()
  };
  if ($('a-voice').value) d.voice = $('a-voice').value;
  if (orderRaw !== '' && !isNaN(Number(orderRaw))) d.order = Number(orderRaw);
  try {
    await putChar(st.edit.id, d);
    toast('保存しました'); go('#/admin');
  } catch (e) { $('a-err').textContent = errText(e); }
}
async function delChar() {
  if (!st.edit || !st.edit.id || !confirm('このキャラを消します。会話の記録は残ります。よいですか？')) return;
  try { await db.collection('booChars').doc(st.edit.id).delete(); st.chars = st.chars.filter((x) => x.id !== st.edit.id); toast('消しました'); go('#/admin'); } catch (e) { toast(errText(e)); }
}

// ---------- 操作 ----------
document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-act]'); if (!b) return;
  const act = b.getAttribute('data-act'), cid = b.getAttribute('data-cid');
  if (act === 'login') {
    const m = $('li-mail').value.trim(), p = $('li-pass').value;
    if (!m || !p) { $('li-err').textContent = 'メールアドレスとパスワードを入れてください'; return; }
    try { await auth.signInWithEmailAndPassword(m, p); } catch (e) { $('li-err').textContent = 'ログインできませんでした（' + esc(e.code || '') + '）'; }
  } else if (act === 'logout') { voiceDrop(); await auth.signOut(); }
  else if (act === 'a2hsOff') { try { localStorage.setItem('boo_a2hs', '1'); } catch (e) {} const el = $('a2hs'); if (el) el.remove(); }
  else if (act === 'send') send(cid);
  else if (act === 'mic') micStart(cid);
  else if (act === 'recSend') micSend(cid);
  else if (act === 'recCancel') micCancel();
  else if (act === 'voice') { BooVoice.unlock(); setVoice(!voiceOn()); toast(voiceOn() ? '返事を声で流します' : '声を止めました'); }
  else if (act === 'nod') { try { localStorage.setItem('boo_nod', nodOn() ? '0' : '1'); } catch (e) {} b.textContent = '待つ間の相づち：' + (nodOn() ? 'オン' : 'オフ'); b.setAttribute('aria-pressed', String(nodOn())); }
  else if (act === 'region') { try { localStorage.setItem('boo_region', region() === 'us-central1' ? 'asia-northeast1' : 'us-central1'); } catch (e) {} st.warmAt = 0; b.textContent = '返事を作る場所：' + REGIONS[region()]; }
  else if (act === 'brain') { const k = Object.keys(BRAINS); try { localStorage.setItem('boo_brain', k[(k.indexOf(brain()) + 1) % k.length]); } catch (e) {} b.textContent = '頭：' + BRAINS[brain()]; }
  else if (act === 'sample') sampleVoice(b);
  else if (act === 'sgGo') { if (st.stage) stagePlay(st.stage.i); }
  else if (act === 'sgAgain') { if (st.stage && st.stage.i) stagePlay(st.stage.i - 1, true); }
  else if (act === 'sgBack') { if (st.stage) stageMove(st.stage.i - 1); }
  else if (act === 'sgTop') stageMove(0);
  else if (act === 'sgSkip') stageSkip();
  else if (act === 'sdSave') sedSave(b);
  else if (/^sd/.test(act)) sedDo(act, Number(b.getAttribute('data-i')));
  else if (act === 'review') review(cid);
  else if (act === 'delThread') delThread(cid);
  else if (act === 'delAll') delAll();
  else if (act === 'role') { st.edit.role = b.getAttribute('data-role'); [].forEach.call(document.querySelectorAll('#a-role button'), (x) => x.setAttribute('aria-pressed', String(x === b))); }
  else if (act === 'saveChar') saveChar();
  else if (act === 'delChar') delChar();
});
// 送る：Enter は改行（スマホで誤って送らない）。PC は Ctrl/⌘＋Enter で送る
document.addEventListener('keydown', (ev) => {
  if (st.stage && !ev.repeat && /^(PageUp|ArrowLeft)$/.test(ev.key)) { ev.preventDefault(); stageMove(st.stage.i - 1); return; }
  // 台本モード：プレゼン用リモコンやキーボードでも送れる（ボタンの上の Enter・スペースは、押した扱いになるのでそのまま）
  if (st.stage && !ev.repeat && (/^(PageDown|ArrowRight)$/.test(ev.key) || (/^( |Enter)$/.test(ev.key) && !(ev.target.closest && ev.target.closest('button,a'))))) { ev.preventDefault(); stagePlay(st.stage.i); return; }
  if (ev.target && ev.target.id === 'say' && ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); const b = $('sendBtn'); if (b) send(b.getAttribute('data-cid')); }
});
document.addEventListener('input', (ev) => {
  if (st.sed && ev.target) { const t = ev.target, k = t.getAttribute('data-k'); if (t.id !== 's-paste') st.sed.dirty = true; if (k) { st.sed.rows[Number(t.getAttribute('data-i'))][k] = t.value; grow(t); } }
  if (ev.target && ev.target.id === 'say') { const t = ev.target; t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight) + 'px'; sayBtns(); }
});

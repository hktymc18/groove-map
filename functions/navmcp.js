/**
 * NAVIGATOR のカレンダーの接続（リモート MCP サーバー・OAuth）
 *   Claude（claude.ai のカスタム接続・Claude Duet など）から、決まった人の予定と ToDo だけを「見る・足す・変える」（ToDo は完了も）。
 *   消す・ユニオン予定・ほかの人のデータにはさわらない。
 *
 *   道（Cloud Functions の navMcp の URL の下）
 *     GET  /.well-known/oauth-protected-resource      … この接続のログイン先（MCP の決まり）
 *     GET  /.well-known/oauth-authorization-server    … ログインの入口・合い言葉の出し先
 *     POST /register    … Claude がこの接続を登録する（戻り先は claude.ai / claude.com だけ）
 *     GET  /authorize   … NAVIGATOR のメールとパスワードを入れる画面
 *     POST /authorize   … 入れた内容を Firebase Auth で確かめる → 使ってよい人なら Claude に戻す
 *     POST /token       … 期限付きの合い言葉（1時間）と、取り直し用（30日）を出す
 *     POST /mcp         … 予定の道具（JSON-RPC）。合い言葉が無い・違う時は 401
 *     POST /app/status・/app/disconnect … NAVIGATOR の設定の画面から（Firebase のログインの印で本人を確かめる）。つながっているか・全部切る
 *
 *   データ
 *     予定        maps/{uid}/events/{id}（アプリと同じ形。updatedBy:'claude' を付ける）
 *     通知の予約  notifQueue/{uid}_{id}（アプリの _notifSync と同じ形。sendReminders が送る）
 *     日程表の下書き  maps/{uid}/meta/hwDraft（send_schedule。アプリが見つけて「確かめて入れる」画面を出す。予定には直接入れない）
 *     接続の記録  mcpClients/{client_id}・mcpAuth/{合い言葉のハッシュ}（ルールに無いので、アプリからは読めない）
 *     ログインの回数  mcpLimit/{メール・IP のハッシュ}（試し過ぎを止める。15分で切れる）
 *   合い言葉そのものは保存しない（SHA-256 のハッシュだけ）。期限が切れた記録は、合い言葉を出すついでに少しずつ消す（sweep）。
 *   使える人：オーナー（ALLOWED）＋アカウント管理 › 新機能のテスト「Claude との接続」（appConfig/features.flags.mcp）の人。
 *   停止・承認待ち・受付で無効の人は使えない（使うたびに確かめる。最大1分は覚えた答えを使う）。
 *
 * firebase-admin・firebase-functions はここでは読み込まない（テストで、にせの db を渡せるように）
 */
const crypto = require('crypto');

// いつでも使える人（Firebase Auth の uid。app.js の OWNER_UIDS と同じ）。ほかの人は「新機能のテスト」で決める（canUse）
const ALLOWED = ['E4WT7EHai5c6WANUgASz42Euu1y1', 'j2DPDAccCygHmR9i5K3bTvHnH0V2']; // 馬越さん・北斗（オーナーの2人）
// Claude の戻り先として許すホスト（https だけ）
const REDIRECT_HOSTS = ['claude.ai', 'claude.com'];
const REDIRECT_PATH = '/api/mcp/auth_callback';
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const CODE_SEC = 300, ACCESS_SEC = 3600, REFRESH_SEC = 30 * 86400;
const MAX_DAYS = 31;      // 一度に見られる期間（読み過ぎ防止）
const FEAT = 'mcp';       // appConfig/features.flags の名前（app.js の FEATURES と同じ）
const OK_SEC = 60;        // 使ってよいかの答えを覚えておく時間
const TRY_SEC = 900, TRY_MAIL = 8, TRY_IP = 60; // ログインを試せる回数（15分）。会場の Wi-Fi は同じ IP になるので IP は多め
const CLIENT_SEC = 30 * 86400; // 登録だけして一度もログインしなかった接続を消すまで
const SPAN_BACK = 14;     // 2日以上の予定を拾うために、前に何日さかのぼって読むか
// Firebase の Web API キー（app.js の firebaseConfig と同じ。公開してよい値）
const API_KEY = 'AIzaSyBHLz19p4wsSi043V0hhE-Crjwv6VBKBro';
const APP_ORIGIN = 'https://hktymc18.github.io/';

// ── 小さい道具 ──
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const rand = () => crypto.randomBytes(32).toString('base64url');
const b64url = (buf) => Buffer.from(buf).toString('base64url');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (v, n) => (typeof v === 'string' ? v : (v == null ? '' : String(v))).trim().slice(0, n);
function hdr(req, name) {
  const h = (req && req.headers) || {};
  if (h[name] !== undefined) return h[name];
  const k = Object.keys(h).find((x) => x.toLowerCase() === name); return k ? h[k] : undefined;
}
function baseUrl(req) {
  if (req && req._base) return req._base; // テスト用（手元の http サーバー）
  const host = String(hdr(req, 'x-forwarded-host') || hdr(req, 'host') || '').split(',')[0].trim();
  return 'https://' + host;
}
function params(req) { // GET は query、POST は body（JSON・フォーム）
  const q = (req && req.query) || {};
  let b = (req && req.body) || {};
  if (typeof b === 'string') { try { b = Object.fromEntries(new URLSearchParams(b)); } catch (e) { b = {}; } }
  if (Buffer.isBuffer && Buffer.isBuffer(b)) { try { b = Object.fromEntries(new URLSearchParams(b.toString('utf8'))); } catch (e) { b = {}; } }
  return Object.assign({}, q, b);
}
const json = (status, body, headers) => ({ status, headers: Object.assign({ 'Cache-Control': 'no-store' }, headers || {}), body });
const oerr = (status, error, desc) => json(status, { error, error_description: desc || error });

// ── 日付と時刻（日本時間） ──
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^(\d{1,2}):(\d{2})$/;
function okDate(s) {
  if (!DATE_RE.test(s || '')) return false;
  const [y, m, d] = s.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
function normTime(s) { // 'H:MM'・'HH:MM'（深夜は 29:59 まで）→ 'HH:MM'。だめなら null
  const m = TIME_RE.exec(String(s || '').trim()); if (!m) return null;
  const h = +m[1], mi = +m[2]; if (h > 29 || mi > 59) return null;
  return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
}
const tmin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
function jstToday(now) { return new Date(now + 9 * 3600000).toISOString().slice(0, 10); }
function addDays(ds, n) { const [y, m, d] = ds.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
function dayDiff(a, b) { const f = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 86400000); }
function jstAt(ds, tm) { const [y, mo, d] = ds.split('-').map(Number), [h, mi] = tm.split(':').map(Number); return Date.UTC(y, mo - 1, d, h - 9, mi); } // 25:00 なども、その日の夜中
const WD = '日月火水木金土';
function dayLb(ds) { const [y, m, d] = ds.split('-').map(Number); return m + '/' + d + '（' + WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + '）'; }

// ── 使ってよい人か ──
//  返す形：'' ＝ 使える、それ以外 ＝ 使えない理由
async function whyNot(db, uid) {
  const get = async (c, id) => { const s = await db.collection(c).doc(id).get(); return s.exists ? (s.data() || {}) : null; };
  const owner = ALLOWED.indexOf(uid) >= 0, u = await get('users', uid);
  if (u && (u.status === 'disabled' || u.deleted === true)) return 'このアカウントは停止されています';
  if (owner) return '';
  if (!u) return 'このアカウントは、この接続を使えません';
  const f = (((await get('appConfig', 'features')) || {}).flags || {})[FEAT] || {}, tester = Array.isArray(f.testers) && f.testers.indexOf(uid) >= 0;
  if (f.on !== true && !tester) return 'このアカウントは、この接続を使えません（いまは一部の人だけのテスト中です）';
  if (u.status === 'pending') return 'このアカウントは承認待ちです。承認されたら使えます';
  if (u.role === 'admin') return '';
  if (typeof u.ckNo === 'string' && u.ckNo && u.ckNo.indexOf('/') < 0) { // 受付の名簿で「無効」の人（ルールの rosterOff と同じ）
    const m = await get('checkinMembers', u.ckNo); if (m && m.active === false) return 'このアカウントは停止されています';
  }
  if (!tester && u.early !== true) { // NAVIGATOR の公開範囲（app.js の _accAllowed と同じ）
    const a = (await get('appAccess', 'mode')) || {};
    if (a.mode === 'early' || (a.mode === 'union' && !(u.union && Array.isArray(a.unions) && a.unions.indexOf(u.union) >= 0))) return 'このアカウントは、まだ NAVIGATOR の公開範囲に入っていません';
  }
  return '';
}
const okMemo = new WeakMap(); // db → { uid: 使ってよいと分かった時刻 }（「使える」だけを1分覚える）
async function canUse(db, uid, now) {
  let m = okMemo.get(db); if (!m) { m = new Map(); okMemo.set(db, m); }
  const at = m.get(uid); if (at !== undefined && now >= at && now - at < OK_SEC * 1000) return true;
  if (await whyNot(db, uid)) { m.delete(uid); return false; }
  if (m.size > 2000) m.clear();
  m.set(uid, now); return true;
}
// ── ログインの試し過ぎを止める（先に1回数えてから確かめる。同時に送られても数え漏れない）──
function clientIp(req) { const L = String(hdr(req, 'x-forwarded-for') || '').split(',').map((x) => x.trim()).filter(Boolean); return L.length ? L[L.length - 1] : ''; } // 最後の1つだけが Google が付けた物（前の方は偽れる）
async function tryOk(db, key, max, now) {
  const ref = db.collection('mcpLimit').doc(sha(key));
  return db.runTransaction(async (t) => {
    const s = await t.get(ref), d = s.exists ? s.data() : null, live = d && d.exp > now;
    if (live && d.n >= max) return false;
    t.set(ref, live ? { n: d.n + 1, exp: d.exp } : { n: 1, exp: now + TRY_SEC * 1000 }); return true;
  });
}
// 期限が切れた記録を少しずつ消す（1回の合い言葉で2件増えるので、それより多く消す）
async function sweep(db, now) {
  for (const c of ['mcpAuth', 'mcpLimit', 'mcpClients']) {
    try { const s = await db.collection(c).where('exp', '<', now).limit(10).get(); await Promise.all(s.docs.map((d) => db.collection(c).doc(d.id).delete())); } catch (e) { console.log('navMcp sweep ' + c + ' ' + e); }
  }
}

// ── OAuth ──
function asMeta(base) {
  return { issuer: base, authorization_endpoint: base + '/authorize', token_endpoint: base + '/token', registration_endpoint: base + '/register',
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['calendar'] };
}
function prMeta(base) { return { resource: base + '/mcp', authorization_servers: [base], scopes_supported: ['calendar'], bearer_methods_supported: ['header'] }; }
function redirectOk(u) {
  try { const x = new URL(String(u)); return x.protocol === 'https:' && REDIRECT_HOSTS.indexOf(x.hostname) >= 0 && x.pathname === REDIRECT_PATH && !x.username && !x.password; } catch (e) { return false; }
}
async function register(db, req, now) {
  const p = params(req), uris = Array.isArray(p.redirect_uris) ? p.redirect_uris.map(String) : [];
  if (!uris.length || uris.length > 5 || !uris.every(redirectOk)) return oerr(400, 'invalid_redirect_uri', '戻り先は https://claude.ai か https://claude.com の ' + REDIRECT_PATH + ' だけです');
  const id = 'nc_' + rand().slice(0, 24), name = str(p.client_name, 80) || 'Claude';
  await db.collection('mcpClients').doc(id).set({ redirect_uris: uris, client_name: name, at: new Date(now).toISOString(), exp: now + CLIENT_SEC * 1000 }); // ログインしたら exp を外す（authorizePost）
  return json(201, { client_id: id, client_name: name, redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', client_id_issued_at: Math.floor(now / 1000) });
}
async function authReq(db, p) { // /authorize の中身を確かめる
  const cid = str(p.client_id, 80), ru = str(p.redirect_uri, 500);
  if (!cid || !/^nc_[A-Za-z0-9_-]{10,40}$/.test(cid)) return { err: 'この接続は登録されていません（client_id）' };
  const cs = await db.collection('mcpClients').doc(cid).get();
  if (!cs.exists) return { err: 'この接続は登録されていません（client_id）' };
  if (!ru || (cs.data().redirect_uris || []).indexOf(ru) < 0) return { err: '戻り先（redirect_uri）が登録と違います' };
  if (p.response_type !== 'code') return { err: 'response_type は code だけです' };
  const ch = str(p.code_challenge, 200);
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(ch) || p.code_challenge_method !== 'S256') return { err: 'PKCE（S256）が必要です' };
  return { cid, ru, ch, state: str(p.state, 500), resource: str(p.resource, 500), scope: str(p.scope, 100) };
}
function loginPage(a, msg, email) {
  const hid = ['client_id', 'redirect_uri', 'state', 'resource', 'scope'].map((k) => '<input type="hidden" name="' + k + '" value="' + esc({ client_id: a.cid, redirect_uri: a.ru, state: a.state, resource: a.resource, scope: a.scope }[k]) + '">').join('')
    + '<input type="hidden" name="response_type" value="code"><input type="hidden" name="code_challenge" value="' + esc(a.ch) + '"><input type="hidden" name="code_challenge_method" value="S256">';
  return '<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NAVIGATOR にログイン</title>'
    + '<style>body{margin:0;background:#1C1A1B;color:#F3F2EE;font-family:system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center}'
    + '.c{width:min(380px,92vw);background:#262425;border:1px solid #3E3A3B;border-radius:20px;padding:26px 22px}h1{font-size:20px;margin:0 0 6px}p{color:#A8A3A4;font-size:13.5px;line-height:1.7;margin:0 0 16px}'
    + 'label{display:block;font-size:12.5px;font-weight:700;color:#A8A3A4;margin:12px 0 6px}input[type=email],input[type=password]{width:100%;box-sizing:border-box;height:48px;border-radius:12px;border:1.5px solid #3E3A3B;background:#1C1A1B;color:#F3F2EE;font-size:16px;padding:0 12px}'
    + 'button{width:100%;height:50px;margin-top:20px;border:0;border-radius:999px;background:#EFFF40;color:#373334;font-size:16px;font-weight:800;cursor:pointer}.e{background:#3a2326;color:#FF9AA2;border-radius:10px;padding:10px 12px;font-size:13px;margin-bottom:6px}'
    + 'ul{color:#A8A3A4;font-size:12.5px;line-height:1.8;padding-left:18px;margin:14px 0 0}</style></head><body><form class="c" method="post" action="authorize">'
    + '<h1>NAVIGATOR にログイン</h1><p>Claude が、あなたの NAVIGATOR の予定と ToDo を使えるようにします。パスワードは Claude には渡りません。</p>'
    + (msg ? '<div class="e">' + esc(msg) + '</div>' : '')
    + '<label>メールアドレス</label><input type="email" name="email" autocomplete="username" required value="' + esc(email || '') + '">'
    + '<label>パスワード</label><input type="password" name="password" autocomplete="current-password" required>' + hid
    + '<button type="submit">ログインして許可する</button><ul><li>できること：自分の予定と ToDo を見る・足す・変える</li><li>できないこと：消す・ほかの人のデータを見る</li><li>予定と ToDo のタイトル・場所・メモ（書いてあるメンバーの名前も）が、あなたの Claude に渡ります</li><li>やめる時：NAVIGATOR の 設定 › Claude との接続</li></ul></form></body></html>';
}
// Firebase Auth（メールとパスワード）で確かめる → uid。違う時は null
async function firebaseSignIn(email, password) {
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + API_KEY, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Referer: APP_ORIGIN }, body: JSON.stringify({ email, password, returnSecureToken: false }) });
  if (!r.ok) return null;
  const d = await r.json().catch(() => ({}));
  return d && d.localId ? d.localId : null;
}
async function authorizeGet(db, req) {
  const a = await authReq(db, params(req));
  if (a.err) return { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, body: '<!doctype html><meta charset="utf-8"><p style="font-family:sans-serif">' + esc(a.err) + '</p>' };
  return { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' }, body: loginPage(a) };
}
async function authorizePost(db, req, now, signIn) {
  const p = params(req), a = await authReq(db, p);
  if (a.err) return { status: 400, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: '<!doctype html><meta charset="utf-8"><p style="font-family:sans-serif">' + esc(a.err) + '</p>' };
  const email = str(p.email, 200), pw = typeof p.password === 'string' ? p.password.slice(0, 200) : '';
  const page = (msg) => ({ status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' }, body: loginPage(a, msg, email) });
  if (!email || !pw) return page('メールアドレスとパスワードを入れてください');
  const mk = 'mail:' + email.toLowerCase(), ip = clientIp(req);
  if ((ip && !(await tryOk(db, 'ip:' + ip, TRY_IP, now))) || !(await tryOk(db, mk, TRY_MAIL, now))) return page('ログインを何度も試したため、止めています。15分たってからもう一度試してください');
  let uid = null; try { uid = await signIn(email, pw); } catch (e) { uid = null; }
  if (!uid) return page('メールアドレスかパスワードが違います');
  await db.collection('mcpLimit').doc(sha(mk)).delete();
  const ng = await whyNot(db, uid); if (ng) return page(ng);
  await db.collection('mcpClients').doc(a.cid).set({ exp: null, usedAt: new Date(now).toISOString() }, { merge: true });
  const code = rand();
  await db.collection('mcpAuth').doc(sha(code)).set({ kind: 'code', uid, client_id: a.cid, redirect_uri: a.ru, code_challenge: a.ch, exp: now + CODE_SEC * 1000, at: new Date(now).toISOString() });
  const u = new URL(a.ru); u.searchParams.set('code', code); if (a.state) u.searchParams.set('state', a.state);
  return { status: 302, headers: { Location: u.toString(), 'Cache-Control': 'no-store' }, body: '' };
}
async function issue(db, uid, cid, now) {
  const at = rand(), rt = rand(), iso = new Date(now).toISOString();
  await db.collection('mcpAuth').doc(sha(at)).set({ kind: 'access', uid, client_id: cid, exp: now + ACCESS_SEC * 1000, at: iso });
  await db.collection('mcpAuth').doc(sha(rt)).set({ kind: 'refresh', uid, client_id: cid, exp: now + REFRESH_SEC * 1000, at: iso });
  await sweep(db, now);
  return json(200, { access_token: at, token_type: 'Bearer', expires_in: ACCESS_SEC, refresh_token: rt, scope: 'calendar' });
}
async function token(db, req, now) {
  const p = params(req), gt = p.grant_type, cid = str(p.client_id, 80);
  if (gt === 'authorization_code') {
    const code = str(p.code, 200), ref = db.collection('mcpAuth').doc(sha(code)), s = code ? await ref.get() : null, d = s && s.exists ? s.data() : null;
    if (!d || d.kind !== 'code') return oerr(400, 'invalid_grant', 'コードが違います');
    await ref.delete(); // 1回だけ
    if (d.exp < now) return oerr(400, 'invalid_grant', 'コードの期限が切れました');
    if (cid !== d.client_id || str(p.redirect_uri, 500) !== d.redirect_uri) return oerr(400, 'invalid_grant', 'client_id か redirect_uri が違います');
    const v = str(p.code_verifier, 200);
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(v) || b64url(crypto.createHash('sha256').update(v).digest()) !== d.code_challenge) return oerr(400, 'invalid_grant', 'PKCE が合いません');
    if (!(await canUse(db, d.uid, now))) return oerr(400, 'invalid_grant', '使えないアカウントです');
    return issue(db, d.uid, d.client_id, now);
  }
  if (gt === 'refresh_token') {
    const rt = str(p.refresh_token, 200), ref = db.collection('mcpAuth').doc(sha(rt)), s = rt ? await ref.get() : null, d = s && s.exists ? s.data() : null;
    if (!d || d.kind !== 'refresh' || d.exp < now || (cid && cid !== d.client_id) || !(await canUse(db, d.uid, now))) return oerr(400, 'invalid_grant', '取り直しの合い言葉が使えません');
    await ref.delete(); // 取り直したら、古い物は使えない
    return issue(db, d.uid, d.client_id, now);
  }
  return oerr(400, 'unsupported_grant_type');
}
async function bearer(db, req, now) { // 合い言葉 → uid（だめなら null）
  const m = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(String(hdr(req, 'authorization') || ''));
  if (!m) return null;
  const s = await db.collection('mcpAuth').doc(sha(m[1])).get(), d = s.exists ? s.data() : null;
  if (!d || d.kind !== 'access' || d.exp < now || !(await canUse(db, d.uid, now))) return null;
  return d.uid;
}
// ── NAVIGATOR の設定の画面から（つながっているか・切る）。本人かは Firebase のログインの印（ID トークン）で確かめる ──
const CORS = { 'Access-Control-Allow-Origin': APP_ORIGIN.replace(/\/$/, ''), Vary: 'Origin' };
async function appApi(db, req, now, verify, cut) {
  const m = /^Bearer\s+(\S{20,4000})$/.exec(String(hdr(req, 'authorization') || ''));
  let uid = ''; try { uid = m && verify ? String((await verify(m[1])).uid || '') : ''; } catch (e) { uid = ''; }
  if (!uid) return json(401, { error: 'login_required' }, CORS);
  const s = await db.collection('mcpAuth').where('uid', '==', uid).get();
  if (cut) { await Promise.all(s.docs.map((d) => db.collection('mcpAuth').doc(d.id).delete())); return json(200, { connected: 0 }, CORS); }
  const L = s.docs.map((d) => d.data()).filter((d) => d.kind === 'refresh' && d.exp > now);
  return json(200, { connected: L.length, last: L.map((d) => d.at || '').sort().pop() || '' }, CORS);
}

// ── 予定 ──
function evOut(e) {
  return { id: e.id, title: e.title || '', date: e.date || '', end_date: e.endDate || '', start_time: e.allDay ? '' : (e.time || ''), end_time: e.allDay ? '' : (e.endTime || ''),
    all_day: !!e.allDay || !e.time, place: e.place || '', memo: e.memo || '', reminder_minutes: (e.remindBefore === '' || e.remindBefore == null) ? null : (+e.remindBefore || 0), repeat: !!e.seriesId };
}
function evLine(o) {
  const tm = o.all_day ? '終日' : (o.start_time + (o.end_time ? '〜' + o.end_time : ''));
  return '- ' + dayLb(o.date) + (o.end_date && o.end_date !== o.date ? '〜' + dayLb(o.end_date) : '') + ' ' + tm + ' ' + o.title
    + (o.place ? '（' + o.place + '）' : '') + (o.memo ? ' メモ：' + o.memo.replace(/\s+/g, ' ').slice(0, 80) : '') + ' [id: ' + o.id + ']';
}
const showMine = (e) => { const linked = (e.memberIds && e.memberIds.length) || e.memberId; if (!linked) return true; if (e.vis) return e.vis !== 'member'; return e.selfShow !== false; };
const tdMine = (e) => { const linked = (e.memberIds && e.memberIds.length) || e.memberId; if (!linked) return true; if (e.vis) return e.vis !== 'member'; return e.selfShow === true; };
// 2026-12: ToDo（ごみ箱・計画シートで先送り／削除にした物・メンバーだけの物は対象外）
const usableTd = (e) => e && e.type === 'task' && !e.deleted && e.shSt !== 'next' && e.shSt !== 'drop' && !/^UN_/.test(e.id || '') && tdMine(e);
const usable = (e) => e && e.type !== 'task' && !e.deleted && !/^UN_/.test(e.id || '') && showMine(e);
// 通知の予約（app.js の _notifSync と同じ）
async function notifSync(db, uid, e, now) {
  const ref = db.collection('notifQueue').doc(uid + '_' + e.id);
  const rb = e.remindBefore, need = !e.done && !e.deleted && e.date && rb !== '' && rb !== undefined && rb !== null && (e.type === 'task' ? tdMine(e) : showMine(e));
  if (need) {
    const fire = jstAt(e.date, e.time || '09:00') - (parseInt(rb, 10) || 0) * 60000;
    if (fire > now) {
      const md = dayLb(e.date).replace(/（.）$/, ''), n = parseInt(rb, 10) || 0;
      const lb = n >= 1440 ? '前日' : (n >= 60 ? (n / 60) + '時間前' : n + '分前');
      await ref.set({ uid, eventId: e.id, fireAt: new Date(fire).toISOString(), title: e.title || '予定', body: md + (e.time ? ' ' + e.time + '〜' : '') + (n > 0 ? '（' + lb + '）' : ' 開始時刻です') });
      return;
    }
  }
  await ref.delete().catch(() => {});
}
// 入った値を確かめて、予定の欄にする（足す・変える 共通）。だめならエラーの文
function applyFields(e, a, isNew) {
  if (a.title !== undefined) { const t = str(a.title, 100); if (!t) return 'title（タイトル）を入れてください'; e.title = t; }
  else if (isNew) return 'title（タイトル）を入れてください';
  if (a.date !== undefined) { if (!okDate(a.date)) return 'date は YYYY-MM-DD で入れてください'; e.date = a.date; }
  else if (isNew) return 'date（日付 YYYY-MM-DD）を入れてください';
  if (a.all_day === true) { e.allDay = true; e.time = ''; e.endTime = ''; }
  if (a.start_time !== undefined) {
    if (a.start_time === '' || a.start_time === null) { e.time = ''; e.endTime = ''; e.allDay = true; }
    else { const t = normTime(a.start_time); if (!t) return 'start_time は HH:MM（0:00〜29:59。25:00 は その日の夜中1時）で入れてください'; e.time = t; e.allDay = false; }
  }
  if (a.end_time !== undefined) {
    if (a.end_time === '' || a.end_time === null) e.endTime = '';
    else { const t = normTime(a.end_time); if (!t) return 'end_time は HH:MM（0:00〜29:59）で入れてください'; e.endTime = t; }
  }
  if (a.all_day === false && !e.time) return '時刻のある予定にする時は start_time も入れてください';
  if (e.time && !e.endTime && (isNew || a.start_time !== undefined)) { const m = Math.min(tmin(e.time) + 60, 29 * 60 + 59); e.endTime = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); } // アプリと同じく1時間
  if (e.endTime && !e.time) e.endTime = '';
  if (a.end_date !== undefined) {
    if (a.end_date === '' || a.end_date === null) e.endDate = '';
    else { if (!okDate(a.end_date)) return 'end_date は YYYY-MM-DD で入れてください'; e.endDate = a.end_date; }
  }
  if (e.endDate && e.endDate === e.date) e.endDate = '';
  if (e.endDate && e.endDate < e.date) return 'end_date が date より前です';
  if (e.endDate && dayDiff(e.date, e.endDate) > 31) return '2日以上の予定は31日までです';
  if (e.time && e.endTime && !e.endDate && tmin(e.endTime) <= tmin(e.time)) return 'end_time は start_time より後にしてください（深夜は 25:00 のように）';
  if (a.place !== undefined) e.place = str(a.place, 100);
  if (a.memo !== undefined) e.memo = str(a.memo, 1000);
  if (a.reminder_minutes !== undefined) {
    if (a.reminder_minutes === null || a.reminder_minutes === '') e.remindBefore = '';
    else { const n = Number(a.reminder_minutes); if (!Number.isInteger(n) || n < 0 || n > 10080) return 'reminder_minutes は 0〜10080（分）で入れてください（0＝開始時刻・null＝通知なし）'; e.remindBefore = n; }
  }
  return '';
}
const TOOLS = [
  { name: 'list_events', title: '予定を見る', description: 'NAVIGATOR の自分の予定を、期間を決めて見る（最長31日）。日付は YYYY-MM-DD・日本時間。from を省くと今日、to を省くと from から7日間。深夜の予定は 25:00 のように、その日の予定として出る。',
    inputSchema: { type: 'object', properties: { from: { type: 'string', description: '始めの日 YYYY-MM-DD（省くと今日）' }, to: { type: 'string', description: '終わりの日 YYYY-MM-DD（省くと from の6日後）' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'find_free_time', title: '空いている時間を出す', description: 'NAVIGATOR の自分の予定を見て、空いている時間を日ごとに出す（最長31日）。日程調整の候補を出す時に使う。from を省くと今日、to を省くと from から7日間。day_start〜day_end（省くと 09:00〜22:00。深夜は 27:00 のように）の間で、min_minutes（省くと60分）以上空いている所を返す。移動などの余裕は buffer_minutes。終日の予定は空き時間から引かず all_day_events に出すので、使う人に確かめること。ユニオン全体の予定は入っていないので、そのことも伝えること。',
    inputSchema: { type: 'object', properties: { from: { type: 'string', description: '始めの日 YYYY-MM-DD（省くと今日）' }, to: { type: 'string', description: '終わりの日 YYYY-MM-DD（省くと from の6日後）' },
      day_start: { type: 'string', description: '1日の始まり HH:MM（省くと 09:00）' }, day_end: { type: 'string', description: '1日の終わり HH:MM（省くと 22:00・29:59 まで）' },
      min_minutes: { type: 'integer', description: '何分以上空いている所を出すか（15〜720・省くと60）' }, buffer_minutes: { type: 'integer', description: '予定の前と後ろに空ける分（0〜180・省くと0）' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'create_event', title: '予定を足す', description: 'NAVIGATOR のカレンダーに自分の予定を1件足す。時刻は HH:MM（深夜は 25:00〜29:59 で、その日の予定のまま）。start_time を省くと終日。end_time を省くと1時間。reminder_minutes で通知（0＝開始時刻、30＝30分前、省く＝通知なし）。',
    inputSchema: { type: 'object', required: ['title', 'date'], additionalProperties: false, properties: {
      title: { type: 'string', description: 'タイトル（100字まで）' }, date: { type: 'string', description: '日付 YYYY-MM-DD' },
      start_time: { type: 'string', description: '開始 HH:MM（省くと終日）' }, end_time: { type: 'string', description: '終了 HH:MM' },
      end_date: { type: 'string', description: '2日以上の予定の最後の日 YYYY-MM-DD' }, place: { type: 'string', description: '場所' }, memo: { type: 'string', description: 'メモ' },
      reminder_minutes: { type: 'integer', description: '何分前に通知するか（0＝開始時刻）' } } },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
  { name: 'update_event', title: '予定を変える', description: 'NAVIGATOR の自分の予定を1件変える（id は list_events で分かる）。入れた欄だけ変わる。繰り返しの予定は、その回だけ変わる。消すことはできない。start_time を "" にすると終日、reminder_minutes を null にすると通知なし。',
    inputSchema: { type: 'object', required: ['id'], additionalProperties: false, properties: {
      id: { type: 'string', description: '予定の id（list_events の [id: …]）' }, title: { type: 'string' }, date: { type: 'string', description: 'YYYY-MM-DD' },
      start_time: { type: 'string', description: 'HH:MM、"" で終日' }, end_time: { type: 'string', description: 'HH:MM' }, end_date: { type: 'string', description: 'YYYY-MM-DD、"" で1日だけ' },
      place: { type: 'string' }, memo: { type: 'string' }, reminder_minutes: { type: ['integer', 'null'], description: '何分前に通知するか（null＝通知なし）' } } },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'list_todos', title: 'ToDo を見る', description: 'NAVIGATOR の自分の、まだ終わっていない ToDo を見る。期限切れ・今日・明日・それ以降（to まで）に分けて出す。to を省くと明日まで。include_undated で期限なしも出す。日付は日本時間。',
    inputSchema: { type: 'object', properties: { to: { type: 'string', description: 'この日までの期限の ToDo を出す YYYY-MM-DD（省くと明日）' }, include_undated: { type: 'boolean', description: '期限なしの ToDo も出す（省くと出さない）' } }, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'create_todo', title: 'ToDo を足す', description: 'NAVIGATOR の自分の ToDo を1件足す。due_date（期限）を入れると、その日の due_time（省くと 9:00）に通知する（アプリと同じ）。reminder_minutes で何分前か、null で通知なし。',
    inputSchema: { type: 'object', required: ['title'], additionalProperties: false, properties: {
      title: { type: 'string', description: 'やること（100字まで）' }, due_date: { type: 'string', description: '期限 YYYY-MM-DD（省くと期限なし）' },
      due_time: { type: 'string', description: '期限の時刻 HH:MM' }, memo: { type: 'string', description: 'メモ' }, reminder_minutes: { type: ['integer', 'null'], description: '何分前に通知するか（省くと時刻ちょうど・null＝通知なし）' } } },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
  { name: 'update_todo', title: 'ToDo を変える', description: 'NAVIGATOR の自分の ToDo を1件変える（id は list_todos で分かる）。done を true で完了、false で未完了に戻す。入れた欄だけ変わる。消すことはできない。due_date を "" で期限なし。',
    inputSchema: { type: 'object', required: ['id'], additionalProperties: false, properties: {
      id: { type: 'string', description: 'ToDo の id（list_todos の [id: …]）' }, title: { type: 'string' }, done: { type: 'boolean', description: 'true＝完了・false＝未完了に戻す' },
      due_date: { type: 'string', description: 'YYYY-MM-DD、"" で期限なし' }, due_time: { type: 'string', description: 'HH:MM、"" で時刻なし' }, memo: { type: 'string' },
      reminder_minutes: { type: ['integer', 'null'], description: '何分前に通知するか（null＝通知なし）' } } },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } },
  { name: 'send_schedule', title: '日程表を送る', description: 'ハウディの日程表（COM・improveonline.jp。日付・内容・時間・SP・MC/AC・会場・オンラインの表）の画像や文字を読み取って、NAVIGATOR の「確かめて入れる」画面に送る。使う人が日程表のスクショを送って「日程表を NAVIGATOR に送って」と言った時に使う（create_event で1件ずつ足さない）。カレンダーにはまだ入らず、本人が NAVIGATOR で確かめて入れる。使えるのはユニオンの管理者・予定係だけ。'
    + ' 読み方：①画像が何枚もある時は、全部を読んでから1回で送る（もう一度送ると置きかわる）。②内容のある日は全部入れる。時間が空の日・（ ）で囲んだ仮の予定も入れ、（ ）はそのまま書く。③content は表に書いてあるまま、項目ごとに改行。欄の幅で折り返しているだけの所はつなげる（「【EARLY」「LANDING】」→「【EARLY LANDING】」）。点線は「-----」の1行にする。①②などの番号も省かない。④読めない字は推測で埋めず、送った後に、どの日のどこが読めなかったかを本人に伝える。⑤年が画像に無い時は、日付の色（土＝水色・日＝赤）と今日の日付から、いちばん近い年にする。⑥first_date・last_date は、画像に写っている最初と最後の日（空の日も数える）。写っていない日の予定を「無くなった」とまちがえないために使う。',
    inputSchema: { type: 'object', required: ['month', 'rows', 'first_date', 'last_date'], additionalProperties: false, properties: {
      month: { type: 'string', description: '日程表の月 YYYY-MM' }, first_date: { type: 'string', description: '画像に写っている最初の日 YYYY-MM-DD' }, last_date: { type: 'string', description: '画像に写っている最後の日 YYYY-MM-DD' },
      rows: { type: 'array', maxItems: 80, description: '内容のある日（1行に1つ）', items: { type: 'object', required: ['date', 'content'], additionalProperties: false, properties: {
        date: { type: 'string', description: 'YYYY-MM-DD' }, content: { type: 'string', description: '内容の欄（項目ごとに改行）' }, time: { type: 'string', description: '時間の欄を書いてあるまま（例 20:00-）。空なら省く' },
        sp: { type: 'string', description: 'SP の欄' }, mc: { type: 'string', description: 'MC/AC の欄' }, place: { type: 'string', description: '会場の欄' }, online: { type: 'boolean', description: 'オンラインの欄に「利用する」があれば true' } } } } } },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } }
];
// ── 日程表の下書き ──
//  ユニオン予定を入れられる人か（ルールの unions/{un}/events の create と同じ：オーナー・所属の管理者・兼務の管理者・予定係）
async function canUnion(db, uid) {
  const get = async (r) => { const s = await r.get(); return s.exists ? (s.data() || {}) : {}; };
  const u = await get(db.collection('users').doc(uid)), un = typeof u.union === 'string' ? u.union : '';
  if (!un || un.indexOf('/') >= 0) return false;
  if (ALLOWED.indexOf(uid) >= 0 || u.role === 'admin') return true;
  const has = (x) => Array.isArray(x) && x.indexOf(uid) >= 0;
  if (has((await get(db.collection('checkinUnions').doc(un))).coreAdmins)) return true;
  return has((await get(db.collection('unions').doc(un).collection('meta').doc('evEditors'))).uids);
}
// 入った値を確かめて、アプリの _hwItems が読む形（{ d, c, t, sp, mc, pl, on }）にする。だめなら文字（エラー）
function scheduleDraft(a) {
  const ym = str(a.month, 10);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) return 'month は YYYY-MM で入れてください';
  const from = a.first_date, to = a.last_date;
  if (!okDate(from) || !okDate(to) || from.slice(0, 7) !== ym || to.slice(0, 7) !== ym || to < from) return 'first_date・last_date は、month の中の日付（YYYY-MM-DD）で入れてください';
  if (!Array.isArray(a.rows) || !a.rows.length) return 'rows（内容のある日）を1つ以上入れてください';
  if (a.rows.length > 80) return 'rows は80までです';
  const rows = [];
  for (const r of a.rows) {
    const o = r && typeof r === 'object' ? r : {};
    if (!okDate(o.date) || o.date < from || o.date > to) return 'rows の date は first_date〜last_date の中の日付（YYYY-MM-DD）で入れてください：' + str(o.date, 20);
    const c = str(o.content, 400); if (!c) return o.date + ' の content（内容）が空です。内容の無い日は入れないでください';
    rows.push({ d: +o.date.slice(5, 7) + '.' + +o.date.slice(8), c, t: str(o.time, 60), sp: str(o.sp, 100), mc: str(o.mc, 100), pl: str(o.place, 100), on: o.online === true ? '利用する' : '' });
  }
  rows.sort((x, y) => +x.d.split('.')[1] - +y.d.split('.')[1]);
  return { v: 1, ym, src: 'claude', from, to, rows };
}
// ── ToDo ──
function tdOut(e, today) {
  const d = e.date || '', st = !d ? 'undated' : (d < today ? 'overdue' : (d === today ? 'today' : (d === addDays(today, 1) ? 'tomorrow' : 'later')));
  return { id: e.id, title: e.title || '', due_date: d, due_time: e.time || '', status: st, done: !!e.done, memo: e.memo || '',
    reminder_minutes: (e.remindBefore === '' || e.remindBefore == null) ? null : (+e.remindBefore || 0), from_plan: !!e.planCat };
}
function tdLine(o) {
  return '- ' + (o.done ? '✓ ' : '') + (o.due_date ? dayLb(o.due_date) + (o.due_time ? ' ' + o.due_time : '') + ' ' : '') + o.title
    + (o.memo ? ' メモ：' + o.memo.replace(/\s+/g, ' ').slice(0, 80) : '') + ' [id: ' + o.id + ']';
}
function applyTodo(e, a, isNew) {
  if (a.title !== undefined) { const t = str(a.title, 100); if (!t) return 'title（やること）を入れてください'; e.title = t; }
  else if (isNew) return 'title（やること）を入れてください';
  if (a.due_date !== undefined) {
    if (a.due_date === '' || a.due_date === null) { e.date = ''; e.time = ''; }
    else { if (!okDate(a.due_date)) return 'due_date は YYYY-MM-DD で入れてください'; e.date = a.due_date; }
  }
  if (a.due_time !== undefined) {
    if (a.due_time === '' || a.due_time === null) e.time = '';
    else { const t = normTime(a.due_time); if (!t) return 'due_time は HH:MM（0:00〜29:59）で入れてください'; e.time = t; }
  }
  if (e.time && !e.date) return 'due_time を入れる時は due_date も入れてください';
  if (a.memo !== undefined) e.memo = str(a.memo, 1000);
  if (a.reminder_minutes !== undefined) {
    if (a.reminder_minutes === null || a.reminder_minutes === '') e.remindBefore = '';
    else { const n = Number(a.reminder_minutes); if (!Number.isInteger(n) || n < 0 || n > 10080) return 'reminder_minutes は 0〜10080（分）で入れてください（null＝通知なし）'; e.remindBefore = n; }
  }
  if (a.done !== undefined) {
    if (typeof a.done !== 'boolean') return 'done は true か false で入れてください';
    if (a.done !== !!e.done) { e.done = a.done; e.completedAt = a.done ? '__now__' : ''; }
  }
  return '';
}
// ── 空いている時間 ──
const hm = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
//  L＝予定（自分の物）。分で数える（from の 0:00 から）。終日・2日以上の予定は、ふさがっているか分からないので「終日の予定」として横に書く
function freeSlots(L, from, to, o) {
  const busy = [];
  L.forEach((e) => {
    if (e.allDay || !e.time || (e.endDate && e.endDate > e.date)) return;
    const b = dayDiff(from, e.date) * 1440, s = tmin(e.time), x = e.endTime ? tmin(e.endTime) : s + 60;
    busy.push([b + s - o.buffer, b + (x > s ? x : s + 60) + o.buffer]);
  });
  busy.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (let i = 0; i <= dayDiff(from, to); i++) {
    const date = addDays(from, i), b = i * 1440, end = b + o.end, slots = [];
    let cur = Math.max(b + o.start, o.nowMin);
    busy.forEach(([s, x]) => { if (x <= cur || s >= end) return; if (s - cur >= o.min) slots.push([cur, s]); cur = Math.max(cur, x); });
    if (end - cur >= o.min) slots.push([cur, end]);
    out.push({ date, free: slots.map(([s, x]) => ({ start_time: hm(s - b), end_time: hm(x - b) })),
      all_day_events: L.filter((e) => (e.allDay || !e.time || (e.endDate && e.endDate > e.date)) && e.date <= date && (e.endDate && e.endDate > e.date ? e.endDate : e.date) >= date).map((e) => e.title || '') });
  }
  return out;
}
const toolText = (text, data, isError) => Object.assign({ content: [{ type: 'text', text }] }, data ? { structuredContent: data } : {}, isError ? { isError: true } : {});
async function callTool(db, uid, name, a, now) {
  a = a && typeof a === 'object' ? a : {};
  const col = db.collection('maps').doc(uid).collection('events');
  if (name === 'list_events' || name === 'find_free_time') {
    const free = name === 'find_free_time', today = jstToday(now), from = a.from === undefined || a.from === '' ? today : a.from;
    if (!okDate(from)) return toolText('from は YYYY-MM-DD で入れてください', null, true);
    const to = a.to === undefined || a.to === '' ? addDays(from, 6) : a.to;
    if (!okDate(to)) return toolText('to は YYYY-MM-DD で入れてください', null, true);
    if (to < from) return toolText('to が from より前です', null, true);
    if (dayDiff(from, to) > MAX_DAYS - 1) return toolText('一度に見られるのは31日までです。期間を分けてください', null, true);
    const o = {};
    if (free) {
      const n = (v, d, lo, hi) => { if (v === undefined || v === null) return d; return Number.isInteger(v) && v >= lo && v <= hi ? v : NaN; };
      const ds = normTime(a.day_start === undefined ? '09:00' : a.day_start), de = normTime(a.day_end === undefined ? '22:00' : a.day_end);
      if (!ds || !de || tmin(de) <= tmin(ds)) return toolText('day_start・day_end は HH:MM（0:00〜29:59）で、終わりを後にしてください', null, true);
      o.start = tmin(ds); o.end = tmin(de); o.min = n(a.min_minutes, 60, 15, 720); o.buffer = n(a.buffer_minutes, 0, 0, 180);
      if (isNaN(o.min) || isNaN(o.buffer)) return toolText('min_minutes は 15〜720、buffer_minutes は 0〜180 で入れてください', null, true);
      o.nowMin = Math.ceil((now - jstAt(from, '00:00')) / 60000 / 15) * 15; // 過ぎた時間は出さない（15分きざみ）
    }
    const snap = await col.where('date', '>=', addDays(from, -SPAN_BACK)).where('date', '<=', to).get();
    const mine = snap.docs.map((d) => Object.assign({ id: d.id }, d.data())).filter(usable);
    if (free) {
      const days = freeSlots(mine, from, to, o);
      const txt = days.map((d) => '- ' + dayLb(d.date) + ' ' + (d.free.length ? d.free.map((x) => x.start_time + '〜' + x.end_time).join('、') : '空きなし') + (d.all_day_events.length ? '（終日の予定：' + d.all_day_events.join('、') + '）' : '')).join('\n');
      return toolText(dayLb(from) + '〜' + dayLb(to) + ' の空いている時間（' + hm(o.start) + '〜' + hm(o.end) + '・' + o.min + '分以上）\n' + txt + '\n※ ユニオン全体の予定は入っていません。終日の予定がある日は、空いているか確かめてください', { from, to, days, union_events_included: false });
    }
    const L = mine
      .filter((e) => (e.endDate && e.endDate > e.date ? e.endDate : e.date) >= from)
      .sort((x, y) => (x.date + (x.allDay || !x.time ? '' : x.time)).localeCompare(y.date + (y.allDay || !y.time ? '' : y.time))).map(evOut);
    const head = dayLb(from) + '〜' + dayLb(to) + ' の予定：' + L.length + '件';
    return toolText(L.length ? head + '\n' + L.map(evLine).join('\n') : head, { from, to, events: L });
  }
  if (name === 'send_schedule') {
    const f = ((((await db.collection('appConfig').doc('features').get()).data() || {}).flags) || {}).hwimp || {};
    if (f.on !== true && !(Array.isArray(f.testers) && f.testers.indexOf(uid) >= 0)) return toolText('日程表を送る機能は、いまは一部の人だけのテスト中です', null, true);
    if (!(await canUnion(db, uid))) return toolText('日程表を送れるのは、ユニオンの管理者と予定係だけです', null, true);
    const d = scheduleDraft(a); if (typeof d === 'string') return toolText(d, null, true);
    d.at = new Date(now).toISOString();
    await db.collection('maps').doc(uid).collection('meta').doc('hwDraft').set(d);
    return toolText(+d.ym.slice(5) + '月の日程表 ' + d.rows.length + '件を NAVIGATOR に送りました。まだカレンダーには入っていません。NAVIGATOR を開くと「日程表が届いています」と出るので、確かめて「入れる」を押すように、使う人に伝えてください。\n'
      + d.rows.map((r) => '- ' + r.d + ' ' + (r.t ? r.t.replace(/\s+/g, ' ') + ' ' : '') + r.c.replace(/\s*\n\s*/g, '・') + (r.pl ? '（' + r.pl + '）' : '')).join('\n'), { month: d.ym, count: d.rows.length, sent_at: d.at });
  }
  if (name === 'create_event') {
    const id = 'ev_' + now + '_' + crypto.randomInt(100000), iso = new Date(now).toISOString();
    const e = { id, type: 'event', done: false, title: '', date: '', time: '', endTime: '', endDate: '', allDay: false, remindBefore: '', memberIds: [], memberId: '', categoryId: '', color: '',
      place: '', priority: 'normal', memo: '', star: false, listId: '', labelId: '', createdAt: iso, updatedAt: iso, updatedBy: 'claude' };
    const er = applyFields(e, a, true); if (er) return toolText(er, null, true);
    if (!e.time) e.allDay = true;
    await col.doc(id).set(e);
    await notifSync(db, uid, e, now);
    const o = evOut(e);
    return toolText('予定を足しました\n' + evLine(o), { event: o });
  }
  if (name === 'update_event') {
    const id = str(a.id, 80);
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || /^UN_/.test(id)) return toolText('id が違います（list_events で出た id を使ってください）', null, true);
    const s = await col.doc(id).get();
    if (!s.exists) return toolText('その予定が見つかりません', null, true);
    const e = Object.assign({ id }, s.data());
    if (!usable(e)) return toolText('この予定は変えられません（ToDo・消した予定・ユニオン予定・メンバーだけに出す予定は対象外）', null, true);
    const b = Object.assign({}, a); delete b.id;
    if (!Object.keys(b).length) return toolText('変える欄を1つ以上入れてください', null, true);
    const er = applyFields(e, b, false); if (er) return toolText(er, null, true);
    e.updatedAt = new Date(now).toISOString(); e.updatedBy = 'claude';
    const put = {}; ['title', 'date', 'time', 'endTime', 'endDate', 'allDay', 'place', 'memo', 'remindBefore', 'updatedAt', 'updatedBy'].forEach((k) => { if (e[k] !== undefined) put[k] = e[k]; });
    await col.doc(id).set(put, { merge: true });
    await notifSync(db, uid, e, now);
    const o = evOut(e);
    return toolText('予定を変えました\n' + evLine(o), { event: o });
  }
  if (name === 'list_todos') {
    const today = jstToday(now), to = a.to === undefined || a.to === '' ? addDays(today, 1) : a.to;
    if (!okDate(to)) return toolText('to は YYYY-MM-DD で入れてください', null, true);
    if (a.include_undated !== undefined && typeof a.include_undated !== 'boolean') return toolText('include_undated は true か false で入れてください', null, true);
    const snap = await col.where('type', '==', 'task').where('done', '==', false).get();
    const ord = { overdue: 0, today: 1, tomorrow: 2, later: 3, undated: 4 };
    const all = snap.docs.map((d) => Object.assign({ id: d.id }, d.data())).filter(usableTd)
      .filter((e) => (e.date ? e.date <= to : a.include_undated === true)).map((e) => tdOut(e, today))
      .sort((x, y) => ord[x.status] - ord[y.status] || (x.due_date + (x.due_time || '99')).localeCompare(y.due_date + (y.due_time || '99')));
    const L = all.slice(0, 100), more = all.length - L.length;
    const G = [['overdue', '期限切れ'], ['today', '今日 ' + dayLb(today)], ['tomorrow', '明日 ' + dayLb(addDays(today, 1))], ['later', 'それ以降（' + dayLb(to) + 'まで）'], ['undated', '期限なし']];
    const txt = G.map(([k, lb]) => { const g = L.filter((o) => o.status === k); return g.length ? lb + '（' + g.length + '件）\n' + g.map(tdLine).join('\n') : ''; }).filter(Boolean).join('\n');
    return toolText('まだ終わっていない ToDo：' + all.length + '件' + (more > 0 ? '（多いので100件まで出しています）' : '') + (txt ? '\n' + txt : ''), { today, to, todos: L, more });
  }
  if (name === 'create_todo') {
    const id = 'ev_' + now + '_' + crypto.randomInt(100000), iso = new Date(now).toISOString();
    const e = { id, done: false, createdAt: iso, type: 'task', title: '', date: '', time: '', endTime: '', endDate: '', remindBefore: 0, memberId: '', categoryId: '', color: '', place: '',
      priority: 'normal', memo: '', star: false, listId: '', labelId: '', updatedAt: iso, updatedBy: 'claude' }; // app.js の _tdMakeTask と同じ形（通知は時刻ちょうど）
    const er = applyTodo(e, a, true); if (er) return toolText(er, null, true);
    await col.doc(id).set(e);
    await notifSync(db, uid, e, now);
    const o = tdOut(e, jstToday(now));
    return toolText('ToDo を足しました\n' + tdLine(o), { todo: o });
  }
  if (name === 'update_todo') {
    const id = str(a.id, 80);
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || /^UN_/.test(id)) return toolText('id が違います（list_todos で出た id を使ってください）', null, true);
    const s = await col.doc(id).get();
    if (!s.exists) return toolText('その ToDo が見つかりません', null, true);
    const e = Object.assign({ id }, s.data());
    if (!usableTd(e)) return toolText('この ToDo は変えられません（予定・ごみ箱・先送りや削除にした物・メンバーだけの物は対象外）', null, true);
    const b = Object.assign({}, a); delete b.id;
    if (!Object.keys(b).length) return toolText('変える欄を1つ以上入れてください', null, true);
    const er = applyTodo(e, b, false); if (er) return toolText(er, null, true);
    const iso = new Date(now).toISOString(); if (e.completedAt === '__now__') e.completedAt = iso;
    e.updatedAt = iso; e.updatedBy = 'claude';
    const put = {}; ['title', 'date', 'time', 'memo', 'remindBefore', 'done', 'completedAt', 'updatedAt', 'updatedBy'].forEach((k) => { if (e[k] !== undefined) put[k] = e[k]; });
    await col.doc(id).set(put, { merge: true });
    await notifSync(db, uid, e, now);
    const o = tdOut(e, jstToday(now));
    return toolText((b.done === true ? 'ToDo を完了にしました' : b.done === false ? 'ToDo を未完了に戻しました' : 'ToDo を変えました') + '\n' + tdLine(o), { todo: o });
  }
  return null;
}
// ── MCP（JSON-RPC） ──
async function rpc(db, uid, m, now) {
  const id = m && m.id, ok = (result) => ({ jsonrpc: '2.0', id, result }), ng = (code, message) => ({ jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } });
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return ng(-32600, 'Invalid Request');
  if (id === undefined) return null; // 知らせ（notifications/…）には返さない
  const p = m.params || {};
  switch (m.method) {
    case 'initialize': return ok({ protocolVersion: PROTOCOLS.indexOf(p.protocolVersion) >= 0 ? p.protocolVersion : PROTOCOLS[0], capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'navigator-calendar', title: 'NAVIGATOR カレンダー', version: '1.0.0' },
      instructions: 'NAVIGATOR（GROOVE MAP）の、ログインした人の予定と ToDo を見る・足す・変える接続です（ToDo は完了にもできる）。日付は YYYY-MM-DD（日本時間）、時刻は HH:MM。深夜は 25:00〜29:59 と書くと、その日の予定のまま入ります。消すことはできません。朝・夜のまとめには list_events と list_todos、日程調整の候補には find_free_time、日程表（COM）の画像には send_schedule を使ってください。' });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call': {
      const r = await callTool(db, uid, p.name, p.arguments, now);
      return r ? ok(r) : ng(-32602, 'Unknown tool: ' + String(p.name).slice(0, 40));
    }
    default: return ng(-32601, 'Method not found');
  }
}
async function mcp(db, req, now) {
  const base = baseUrl(req);
  const uid = await bearer(db, req, now);
  if (!uid) return json(401, { error: 'invalid_token', error_description: 'ログインが必要です' }, { 'WWW-Authenticate': 'Bearer resource_metadata="' + base + '/.well-known/oauth-protected-resource", error="invalid_token"' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); } }
  if (Buffer.isBuffer && Buffer.isBuffer(b)) { try { b = JSON.parse(b.toString('utf8')); } catch (e) { return json(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); } }
  if (Array.isArray(b)) {
    if (!b.length || b.length > 20) return json(400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } });
    const out = []; for (const m of b) { const r = await rpc(db, uid, m, now); if (r) out.push(r); }
    return out.length ? json(200, out, { 'Content-Type': 'application/json' }) : { status: 202, headers: {}, body: '' };
  }
  const r = await rpc(db, uid, b, now);
  return r ? json(200, r, { 'Content-Type': 'application/json' }) : { status: 202, headers: {}, body: '' };
}

// ── 入口（道ごとに振り分ける）。返す形 { status, headers, body } ──
async function handle(db, req, o) {
  const now = (o && o.now) || Date.now(), signIn = (o && o.signIn) || firebaseSignIn;
  const path = String(req.path || '/').replace(/\/+$/, '') || '/', meth = String(req.method || 'GET').toUpperCase(), base = baseUrl(req);
  if (meth === 'OPTIONS') return { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id' }, body: '' };
  if (/^\/\.well-known\/oauth-protected-resource(\/mcp)?$/.test(path) && meth === 'GET') return json(200, prMeta(base), { 'Access-Control-Allow-Origin': '*' });
  if (/^\/\.well-known\/(oauth-authorization-server|openid-configuration)(\/mcp)?$/.test(path) && meth === 'GET') return json(200, asMeta(base), { 'Access-Control-Allow-Origin': '*' });
  if ((path === '/app/status' || path === '/app/disconnect') && meth === 'POST') return appApi(db, req, now, o && o.verify, path === '/app/disconnect');
  if (path === '/register' && meth === 'POST') return register(db, req, now);
  if (path === '/authorize' && meth === 'GET') return authorizeGet(db, req);
  if (path === '/authorize' && meth === 'POST') return authorizePost(db, req, now, signIn);
  if (path === '/token' && meth === 'POST') return token(db, req, now);
  if (path === '/mcp' || path === '/') {
    if (meth === 'POST') return mcp(db, req, now);
    if (path === '/' && meth === 'GET') return { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: 'NAVIGATOR カレンダーの接続です。Claude の「カスタム接続」に ' + base + '/mcp を入れてください。' };
    return json(405, { error: 'method_not_allowed' }, { Allow: 'POST' });
  }
  return json(404, { error: 'not_found' });
}

module.exports = { handle, firebaseSignIn, ALLOWED, TOOLS, _t: { canUnion, scheduleDraft, whyNot, freeSlots, sweep, normTime, okDate, jstAt, jstToday, addDays, redirectOk, applyFields, notifSync, sha } };

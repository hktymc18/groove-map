// 2026-12：NAVIGATOR カレンダーの接続（functions/navmcp.js）。にせのデータベース・にせのログイン（架空データ）
//   OAuth（登録→ログイン→合い言葉→取り直し）・使える人だけ・予定を見る/足す/変える・消せない・ToDo やユニオン予定は対象外・通知の予約
const path = require('path'), crypto = require('crypto');
const N = require(path.join(__dirname, '../../../functions/navmcp.js'));
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
function fakeDb(store) {
  const cp = (d) => d === undefined ? undefined : JSON.parse(JSON.stringify(d));
  const snap = (p) => ({ id: p.split('/').pop(), exists: store[p] !== undefined, data: () => cp(store[p]) });
  const ref = (p) => ({ path: p, id: p.split('/').pop(), get: async () => snap(p),
    set: async (d, o) => { store[p] = o && o.merge ? Object.assign({}, store[p] || {}, cp(d)) : cp(d); },
    delete: async () => { delete store[p]; }, collection: (n) => col(p + '/' + n) });
  const cmp = { '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '==': (a, b) => a === b, '<': (a, b) => typeof a === typeof b && a < b };
  const col = (p, fs, lim) => ({ limit: (n) => col(p, fs, n), doc: (id) => ref(p + '/' + id), where: (f, op, v) => col(p, (fs || []).concat([[f, op, v]])),
    get: async () => { reads.n++; const docs = Object.keys(store).filter((k) => k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') < 0)
      .filter((k) => (fs || []).every(([f, op, v]) => store[k][f] !== undefined && cmp[op](store[k][f], v))).slice(0, lim || Infinity).map(snap); return { docs }; } });
  const reads = { n: 0 };
  return { collection: (n) => col(n), reads, runTransaction: (f) => f({ get: (r) => r.get(), set: (r, d) => { r.set(d); } }) };
}
const MAKO = N.ALLOWED[0], OTHER = 'uOther123';
const signIn = async (email, pw) => (email === 'mako@example.com' && pw === 'pw-ok' ? MAKO : (email === 'other@example.com' && pw === 'pw-ok' ? OTHER : null));
const verify = async (t) => { if (t.indexOf('idtok-') !== 0) throw new Error('bad'); return { uid: t.slice(6).replace(/_+$/, '') }; };
const NOW = Date.UTC(2026, 11, 17, 3, 0); // 2026-12-17 12:00 JST
const H = { host: 'navmcp-abc-an.a.run.app' }, BASE = 'https://navmcp-abc-an.a.run.app';
const R = (db, method, p, o) => N.handle(db, Object.assign({ method, path: p, headers: Object.assign({}, H, (o && o.headers) || {}), query: (o && o.query) || {}, body: o && o.body }), { verify, now: (o && o.now) || NOW, signIn });
const CB = 'https://claude.ai/api/mcp/auth_callback';
const verifier = crypto.randomBytes(40).toString('base64url'), challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
(async () => {
  const store = {
    ['users/' + MAKO]: { name: '見本 馬', status: 'active' },
    ['maps/' + MAKO + '/events/ev1']: { id: 'ev1', type: 'event', title: 'FT 見本さん', date: '2026-12-18', time: '10:00', endTime: '11:30', place: '熊本', memo: '' },
    ['maps/' + MAKO + '/events/ev2']: { id: 'ev2', type: 'event', title: '振り返り会', date: '2026-12-18', time: '25:00', endTime: '27:00' },
    ['maps/' + MAKO + '/events/ev3']: { id: 'ev3', type: 'task', title: '見本のToDo', date: '2026-12-18' },
    ['maps/' + MAKO + '/events/ev4']: { id: 'ev4', type: 'event', title: '消した予定', date: '2026-12-19', deleted: true },
    ['maps/' + MAKO + '/events/ev5']: { id: 'ev5', type: 'event', title: '合宿', date: '2026-12-10', endDate: '2026-12-18', allDay: true },
    ['maps/' + MAKO + '/events/ev6']: { id: 'ev6', type: 'event', title: '先の予定', date: '2027-02-01', time: '09:00' },
    ['maps/' + MAKO + '/events/ev7']: { id: 'ev7', type: 'event', title: 'メンバーだけ', date: '2026-12-18', time: '12:00', memberIds: ['m1'], vis: 'member' },
    ['maps/' + OTHER + '/events/x1']: { id: 'x1', type: 'event', title: 'ほかの人の予定', date: '2026-12-18', time: '10:00' }
  };
  const db = fakeDb(store);
  c('いつでも使える人：オーナーの2人だけ', N.ALLOWED.length === 2 && N.ALLOWED.indexOf('E4WT7EHai5c6WANUgASz42Euu1y1') >= 0 && N.ALLOWED.indexOf('j2DPDAccCygHmR9i5K3bTvHnH0V2') >= 0 && N.ALLOWED.indexOf(OTHER) < 0, JSON.stringify(N.ALLOWED));
  // ── 案内（.well-known） ──
  const pr = await R(db, 'GET', '/.well-known/oauth-protected-resource');
  c('保護された資源の案内：resource は /mcp・ログイン先はこの URL', pr.status === 200 && pr.body.resource === BASE + '/mcp' && pr.body.authorization_servers[0] === BASE);
  const as = await R(db, 'GET', '/.well-known/oauth-authorization-server');
  c('ログインの案内：authorize・token・register・S256', as.body.authorization_endpoint === BASE + '/authorize' && as.body.token_endpoint === BASE + '/token' && as.body.registration_endpoint === BASE + '/register' && as.body.code_challenge_methods_supported.join() === 'S256');
  // ── 合い言葉なしは 401（ログインの案内つき） ──
  const u0 = await R(db, 'POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list' } });
  c('合い言葉なしの /mcp は 401・WWW-Authenticate に案内の URL', u0.status === 401 && /resource_metadata="https:\/\/navmcp-abc-an\.a\.run\.app\/\.well-known\/oauth-protected-resource"/.test(u0.headers['WWW-Authenticate']));
  // ── 登録 ──
  const bad = await R(db, 'POST', '/register', { body: { redirect_uris: ['https://evil.example.com/api/mcp/auth_callback'], client_name: 'x' } });
  c('戻り先が claude.ai / claude.com 以外の登録は断る', bad.status === 400);
  const bad2 = await R(db, 'POST', '/register', { body: { redirect_uris: ['http://claude.ai/api/mcp/auth_callback'] } });
  c('http の戻り先も断る', bad2.status === 400);
  const rg = await R(db, 'POST', '/register', { body: { redirect_uris: [CB], client_name: 'Claude' } });
  const cid = rg.body.client_id;
  c('claude.ai の戻り先なら登録できる（client_id）', rg.status === 201 && /^nc_/.test(cid) && store['mcpClients/' + cid]);
  // ── ログイン画面 ──
  const q = { client_id: cid, redirect_uri: CB, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 'st-1', resource: BASE + '/mcp' };
  const g = await R(db, 'GET', '/authorize', { query: q });
  c('ログイン画面（メール・パスワード・「Claude には渡りません」）', g.status === 200 && /type="email"/.test(g.body) && /type="password"/.test(g.body) && /Claude には渡りません/.test(g.body));
  const g2 = await R(db, 'GET', '/authorize', { query: Object.assign({}, q, { redirect_uri: 'https://claude.ai/api/mcp/other' }) });
  c('登録と違う戻り先は断る', g2.status === 400);
  const g3 = await R(db, 'GET', '/authorize', { query: Object.assign({}, q, { code_challenge_method: 'plain' }) });
  c('PKCE が S256 でないと断る', g3.status === 400);
  const p1 = await R(db, 'POST', '/authorize', { body: Object.assign({}, q, { email: 'mako@example.com', password: 'wrong' }) });
  c('パスワード違いは画面に戻る（コードは出ない）', p1.status === 200 && /違います/.test(p1.body));
  const p2 = await R(db, 'POST', '/authorize', { body: Object.assign({}, q, { email: 'other@example.com', password: 'pw-ok' }) });
  c('使ってよい人でなければ「使えません」（ほかのメンバーは使えない）', p2.status === 200 && /この接続を使えません/.test(p2.body));
  const p3 = await R(db, 'POST', '/authorize', { body: Object.assign({}, q, { email: 'mako@example.com', password: 'pw-ok' }) });
  const loc = p3.headers && p3.headers.Location ? new URL(p3.headers.Location) : null, code = loc && loc.searchParams.get('code');
  c('使ってよい人なら Claude の戻り先にコードと state を付けて戻す', p3.status === 302 && loc.origin + loc.pathname === CB && !!code && loc.searchParams.get('state') === 'st-1');
  c('コードそのものは保存しない（ハッシュだけ）', !Object.keys(store).some((k) => k.indexOf(code) >= 0));
  // ── 合い言葉 ──
  const t0 = await R(db, 'POST', '/token', { body: { grant_type: 'authorization_code', code, client_id: cid, redirect_uri: CB, code_verifier: 'x'.repeat(43) } });
  c('PKCE の確かめが合わないと断る', t0.status === 400 && t0.body.error === 'invalid_grant');
  const p4 = await R(db, 'POST', '/authorize', { body: Object.assign({}, q, { email: 'mako@example.com', password: 'pw-ok' }) });
  const code2 = new URL(p4.headers.Location).searchParams.get('code');
  const t1 = await R(db, 'POST', '/token', { body: { grant_type: 'authorization_code', code: code2, client_id: cid, redirect_uri: CB, code_verifier: verifier } });
  c('正しいコード＋PKCE で合い言葉（1時間）と取り直し用が出る', t1.status === 200 && t1.body.token_type === 'Bearer' && t1.body.expires_in === 3600 && !!t1.body.access_token && !!t1.body.refresh_token);
  const t1b = await R(db, 'POST', '/token', { body: { grant_type: 'authorization_code', code: code2, client_id: cid, redirect_uri: CB, code_verifier: verifier } });
  c('同じコードは2回使えない', t1b.status === 400);
  const p5 = await R(db, 'POST', '/authorize', { body: Object.assign({}, q, { email: 'mako@example.com', password: 'pw-ok' }) });
  const code3 = new URL(p5.headers.Location).searchParams.get('code');
  const t1c = await R(db, 'POST', '/token', { now: NOW + 6 * 60000, body: { grant_type: 'authorization_code', code: code3, client_id: cid, redirect_uri: CB, code_verifier: verifier } });
  c('コードは5分で切れる', t1c.status === 400);
  const AT = t1.body.access_token, auth = { authorization: 'Bearer ' + AT };
  const call = (method, params, o) => R(db, 'POST', '/mcp', Object.assign({ headers: auth, body: { jsonrpc: '2.0', id: 7, method, params } }, o || {}));
  // ── MCP ──
  const ini = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  c('initialize：プロトコル・道具あり・名前', ini.status === 200 && ini.body.result.protocolVersion === '2025-06-18' && ini.body.result.capabilities.tools && ini.body.result.serverInfo.name === 'navigator-calendar');
  const nt = await R(db, 'POST', '/mcp', { headers: auth, body: { jsonrpc: '2.0', method: 'notifications/initialized' } });
  c('知らせ（id なし）は 202', nt.status === 202);
  const tl = await call('tools/list', {});
  c('道具は予定と ToDo の「見る・足す・変える」だけ（消すは無い）', tl.body.result.tools.map((t) => t.name).join() === 'list_events,find_free_time,create_event,update_event,list_todos,create_todo,update_todo,send_schedule' && !tl.body.result.tools.some((t) => /delete|remove/.test(t.name)));
  const ls = await call('tools/call', { name: 'list_events', arguments: { from: '2026-12-18', to: '2026-12-18' } });
  const ev = ls.body.result.structuredContent.events, ids = ev.map((e) => e.id).join();
  c('見る：その日の自分の予定（時刻順・2日以上の予定も）', ids === 'ev5,ev1,ev2', ids);
  c('見る：ToDo・消した予定・メンバーだけの予定・ほかの人の予定は出ない', !/ev3|ev4|ev7|x1/.test(ids));
  c('見る：深夜は 25:00〜27:00 のまま', ev.find((e) => e.id === 'ev2').start_time === '25:00' && /25:00〜27:00 振り返り会/.test(ls.body.result.content[0].text));
  const ls0 = await call('tools/call', { name: 'list_events', arguments: {} });
  c('見る：何も入れないと今日から7日間', ls0.body.result.structuredContent.from === '2026-12-17' && ls0.body.result.structuredContent.to === '2026-12-23');
  const lsx = await call('tools/call', { name: 'list_events', arguments: { from: '2026-12-01', to: '2027-02-28' } });
  c('見る：31日を超える期間は断る（読み過ぎ防止）', lsx.body.result.isError === true);
  // 足す
  const cr = await call('tools/call', { name: 'create_event', arguments: { title: 'CT 見本さん', date: '2026-12-20', start_time: '13:00', reminder_minutes: 30, place: '福岡' } });
  const ne = cr.body.result.structuredContent && cr.body.result.structuredContent.event;
  const doc = ne && store['maps/' + MAKO + '/events/' + ne.id];
  c('足す：アプリと同じ形で保存（終わりは1時間後・Claude の印）', !!doc && doc.type === 'event' && doc.time === '13:00' && doc.endTime === '14:00' && doc.updatedBy === 'claude' && doc.remindBefore === 30 && Array.isArray(doc.memberIds));
  const nq = ne && store['notifQueue/' + MAKO + '_' + ne.id];
  c('足す：通知を予約（12/20 13:00 の30分前＝12:30 JST）', !!nq && nq.fireAt === '2026-12-20T03:30:00.000Z' && nq.title === 'CT 見本さん' && /30分前/.test(nq.body), nq && nq.fireAt);
  const cr2 = await call('tools/call', { name: 'create_event', arguments: { title: '深夜ミーティング', date: '2026-12-20', start_time: '25:00', end_time: '27:00' } });
  const d2 = store['maps/' + MAKO + '/events/' + cr2.body.result.structuredContent.event.id];
  c('足す：27時まで、その日の予定として入る（通知なしなら予約しない）', d2.date === '2026-12-20' && d2.time === '25:00' && d2.endTime === '27:00' && !store['notifQueue/' + MAKO + '_' + d2.id]);
  const cr3 = await call('tools/call', { name: 'create_event', arguments: { title: '終日の予定', date: '2026-12-21' } });
  c('足す：時刻なしは終日', store['maps/' + MAKO + '/events/' + cr3.body.result.structuredContent.event.id].allDay === true);
  const e1 = await call('tools/call', { name: 'create_event', arguments: { title: 'x', date: '2026-13-01' } });
  const e2 = await call('tools/call', { name: 'create_event', arguments: { title: 'x', date: '2026-12-20', start_time: '30:00' } });
  const e3 = await call('tools/call', { name: 'create_event', arguments: { title: 'x', date: '2026-12-20', start_time: '15:00', end_time: '14:00' } });
  const e4 = await call('tools/call', { name: 'create_event', arguments: { date: '2026-12-20' } });
  c('足す：おかしい日付・30時・終わりが前・タイトルなしは断る', [e1, e2, e3, e4].every((r) => r.body.result.isError === true));
  // 変える
  const up = await call('tools/call', { name: 'update_event', arguments: { id: 'ev1', start_time: '10:30', end_time: '12:00', memo: '持ち物：資料' } });
  const u1 = store['maps/' + MAKO + '/events/ev1'];
  c('変える：入れた欄だけ変わる（タイトル・場所はそのまま）', u1.time === '10:30' && u1.endTime === '12:00' && u1.memo === '持ち物：資料' && u1.title === 'FT 見本さん' && u1.place === '熊本' && u1.updatedBy === 'claude');
  const up2 = await call('tools/call', { name: 'update_event', arguments: { id: 'ev3', title: 'x' } });
  const up3 = await call('tools/call', { name: 'update_event', arguments: { id: 'ev4', title: 'x' } });
  const up4 = await call('tools/call', { name: 'update_event', arguments: { id: 'x1', title: 'x' } });
  const up5 = await call('tools/call', { name: 'update_event', arguments: { id: 'UN_abc', title: 'x' } });
  c('変える：ToDo・消した予定・ほかの人の予定・ユニオン予定は変えられない', [up2, up3, up4, up5].every((r) => r.body.result.isError === true) && store['maps/' + OTHER + '/events/x1'].title === 'ほかの人の予定');
  const upN = await call('tools/call', { name: 'update_event', arguments: { id: ne.id, reminder_minutes: null } });
  c('変える：通知なしにすると予約も消える', !store['notifQueue/' + MAKO + '_' + ne.id] && store['maps/' + MAKO + '/events/' + ne.id].remindBefore === '');
  const del = await call('tools/call', { name: 'delete_event', arguments: { id: 'ev1' } });
  c('消す道具は無い（エラー・予定は残る）', !!del.body.error && !!store['maps/' + MAKO + '/events/ev1']);
  // ── ToDo ──
  Object.assign(store, {
    ['maps/' + MAKO + '/events/t1']: { id: 't1', type: 'task', title: '期限切れの見本タスク', date: '2026-12-15', time: '', done: false },
    ['maps/' + MAKO + '/events/t2']: { id: 't2', type: 'task', title: '今日の見本タスク', date: '2026-12-17', time: '18:00', done: false, remindBefore: 0 },
    ['maps/' + MAKO + '/events/t3']: { id: 't3', type: 'task', title: '明日の見本タスク', date: '2026-12-18', time: '', done: false },
    ['maps/' + MAKO + '/events/t4']: { id: 't4', type: 'task', title: '来週の見本タスク', date: '2026-12-24', time: '', done: false },
    ['maps/' + MAKO + '/events/t5']: { id: 't5', type: 'task', title: '期限なしの見本タスク', date: '', time: '', done: false },
    ['maps/' + MAKO + '/events/t6']: { id: 't6', type: 'task', title: '終わった見本タスク', date: '2026-12-17', done: true },
    ['maps/' + MAKO + '/events/t7']: { id: 't7', type: 'task', title: 'ごみ箱の見本タスク', date: '2026-12-17', done: false, deleted: true },
    ['maps/' + MAKO + '/events/t8']: { id: 't8', type: 'task', title: '先送りした見本タスク', date: '2026-12-17', done: false, shSt: 'next' },
    ['maps/' + MAKO + '/events/t9']: { id: 't9', type: 'task', title: 'メンバーだけの見本タスク', date: '2026-12-17', done: false, memberIds: ['m1'], vis: 'member' },
    ['maps/' + OTHER + '/events/t10']: { id: 't10', type: 'task', title: 'ほかの人のタスク', date: '2026-12-17', done: false }
  });
  const lt = await call('tools/call', { name: 'list_todos', arguments: {} });
  const tds = lt.body.result.structuredContent.todos, tid = tds.map((t) => t.id).join();
  c('ToDo を見る：まだの物を、期限切れ→今日→明日（明日まで）', tid === 't1,t2,t3', tid);
  c('ToDo を見る：終わった・ごみ箱・先送り・メンバーだけ・ほかの人の物は出ない', !/t6|t7|t8|t9|t10/.test(tid));
  c('ToDo を見る：分けて書く（期限切れ・今日・明日）', /期限切れ（1件）[\s\S]*今日 12\/17（木）（1件）[\s\S]*明日 12\/18（金）（1件）/.test(lt.body.result.content[0].text), lt.body.result.content[0].text.slice(0, 120));
  c('ToDo を見る：状態の印', tds[0].status === 'overdue' && tds[1].status === 'today' && tds[2].status === 'tomorrow');
  const lt2 = await call('tools/call', { name: 'list_todos', arguments: { to: '2026-12-31', include_undated: true } });
  c('ToDo を見る：to と 期限なしを入れると、それ以降と期限なしも', lt2.body.result.structuredContent.todos.map((t) => t.id).join() === 't1,t2,t3,t4,t5');
  const ctd = await call('tools/call', { name: 'create_todo', arguments: { title: '見本さんに連絡', due_date: '2026-12-19', due_time: '20:00' } });
  const nt2 = ctd.body.result.structuredContent.todo, tdoc = store['maps/' + MAKO + '/events/' + nt2.id];
  c('ToDo を足す：アプリと同じ形（type task・通知は時刻ちょうど・Claude の印）', tdoc.type === 'task' && tdoc.done === false && tdoc.date === '2026-12-19' && tdoc.time === '20:00' && tdoc.remindBefore === 0 && tdoc.updatedBy === 'claude');
  const tq = store['notifQueue/' + MAKO + '_' + nt2.id];
  c('ToDo を足す：通知を予約（12/19 20:00 JST）', !!tq && tq.fireAt === '2026-12-19T11:00:00.000Z' && /開始時刻です/.test(tq.body), tq && tq.fireAt);
  const ctd2 = await call('tools/call', { name: 'create_todo', arguments: { title: '期限なしの見本' } });
  c('ToDo を足す：期限なしなら通知の予約もしない', ctd2.body.result.structuredContent.todo.due_date === '' && !store['notifQueue/' + MAKO + '_' + ctd2.body.result.structuredContent.todo.id]);
  const ctd3 = await call('tools/call', { name: 'create_todo', arguments: { title: 'x', due_time: '10:00' } });
  c('ToDo を足す：時刻だけ（期限の日なし）は断る', ctd3.body.result.isError === true);
  const dn = await call('tools/call', { name: 'update_todo', arguments: { id: nt2.id, done: true } });
  const dd = store['maps/' + MAKO + '/events/' + nt2.id];
  c('ToDo を完了にする：done と completedAt・通知の予約は消える', dd.done === true && /^2026-12-17T/.test(dd.completedAt) && !store['notifQueue/' + MAKO + '_' + nt2.id] && /完了にしました/.test(dn.body.result.content[0].text));
  const und = await call('tools/call', { name: 'update_todo', arguments: { id: nt2.id, done: false } });
  c('ToDo を未完了に戻す：通知の予約も戻る', store['maps/' + MAKO + '/events/' + nt2.id].done === false && store['maps/' + MAKO + '/events/' + nt2.id].completedAt === '' && !!store['notifQueue/' + MAKO + '_' + nt2.id]);
  const ut = await call('tools/call', { name: 'update_todo', arguments: { id: 't3', due_date: '2026-12-20', memo: '資料を持っていく' } });
  c('ToDo を変える：入れた欄だけ', store['maps/' + MAKO + '/events/t3'].date === '2026-12-20' && store['maps/' + MAKO + '/events/t3'].memo === '資料を持っていく' && store['maps/' + MAKO + '/events/t3'].title === '明日の見本タスク');
  const tb1 = await call('tools/call', { name: 'update_todo', arguments: { id: 'ev1', done: true } });
  const tb2 = await call('tools/call', { name: 'update_todo', arguments: { id: 't7', done: true } });
  const tb3 = await call('tools/call', { name: 'update_todo', arguments: { id: 't10', done: true } });
  const tb4 = await call('tools/call', { name: 'update_event', arguments: { id: 't1', title: 'x' } });
  c('ToDo を変える：予定・ごみ箱・ほかの人の物は断る／予定の道具では ToDo を変えられない', [tb1, tb2, tb3, tb4].every((r) => r.body.result.isError === true) && store['maps/' + OTHER + '/events/t10'].done === false);
  // 合い言葉の期限・取り直し
  const ex = await call('tools/list', {}, { now: NOW + 3601 * 1000 });
  c('合い言葉は1時間で切れる（401）', ex.status === 401);
  const rf = await R(db, 'POST', '/token', { body: { grant_type: 'refresh_token', refresh_token: t1.body.refresh_token, client_id: cid } });
  c('取り直し用で新しい合い言葉が出る', rf.status === 200 && rf.body.access_token && rf.body.access_token !== AT);
  const rf2 = await R(db, 'POST', '/token', { body: { grant_type: 'refresh_token', refresh_token: t1.body.refresh_token, client_id: cid } });
  c('使った取り直し用は2回使えない', rf2.status === 400);
  const ok2 = await R(db, 'POST', '/mcp', { headers: { authorization: 'Bearer ' + rf.body.access_token }, body: { jsonrpc: '2.0', id: 1, method: 'ping' } });
  c('新しい合い言葉で使える', ok2.status === 200 && ok2.body.result);
  const wrong = await R(db, 'POST', '/mcp', { headers: { authorization: 'Bearer ' + 'A'.repeat(43) }, body: { jsonrpc: '2.0', id: 1, method: 'ping' } });
  c('違う合い言葉は 401', wrong.status === 401);
  c('合い言葉そのものは保存しない（ハッシュだけ）', !JSON.stringify(store).includes(AT) && !JSON.stringify(store).includes(t1.body.refresh_token));
  // ── v956：ほかの人にも（新機能のテスト）・止めた人・試し過ぎ・空き時間・切る・掃除 ──
  const why = N._t.whyNot, U = 'users/' + OTHER, F = (o) => { store['appConfig/features'] = { flags: { mcp: o } }; };
  store[U] = { name: '見本 他', status: 'active', union: '見本ユニオン' };
  F({ on: false, testers: [] });
  c('テスト中：選ばれていない人は使えない', /テスト中/.test(await why(db, OTHER)));
  F({ on: false, testers: [OTHER] });
  c('テスト中：先に見られる人は使える', await why(db, OTHER) === '');
  F({ on: true, testers: [] });
  c('全員に公開：だれでも使える', await why(db, OTHER) === '');
  store['appAccess/mode'] = { mode: 'early' };
  c('公開範囲（先行利用だけ）の外の人は使えない', /公開範囲/.test(await why(db, OTHER)));
  store['appAccess/mode'] = { mode: 'union', unions: ['見本ユニオン'] };
  c('公開範囲（ユニオン単位）に入っていれば使える', await why(db, OTHER) === '');
  delete store['appAccess/mode'];
  store[U].status = 'pending'; c('承認待ちは使えない', /承認待ち/.test(await why(db, OTHER)));
  store[U].status = 'disabled'; c('停止中は使えない', /停止/.test(await why(db, OTHER)));
  store[U].status = 'active'; store[U].ckNo = '0001'; store['checkinMembers/0001'] = { active: false };
  c('受付の名簿で無効の人は使えない', /停止/.test(await why(db, OTHER)));
  delete store[U].ckNo;
  c('アカウントが無い人は使えない', !!(await why(db, 'uNone')));
  const login = async (email, pw, h, now) => R(db, 'POST', '/authorize', { now, headers: h, body: Object.assign({}, q, { email, password: pw }) });
  const o1 = await login('other@example.com', 'pw-ok'), oc = new URL(o1.headers.Location).searchParams.get('code');
  const ot = await R(db, 'POST', '/token', { body: { grant_type: 'authorization_code', code: oc, client_id: cid, redirect_uri: CB, code_verifier: verifier } });
  const ocall = (now, name, args) => R(db, 'POST', '/mcp', { now, headers: { authorization: 'Bearer ' + ot.body.access_token }, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: name || 'list_events', arguments: args || { from: '2026-12-18', to: '2026-12-18' } } } });
  const ol = await ocall(NOW);
  c('ほかの人が使うと、その人の予定だけ（ほかの人の予定は出ない）', ol.body.result.structuredContent.events.map((e) => e.id).join() === 'x1');
  store[U].status = 'disabled';
  c('使っている途中で止めたら、1分後には使えない（401）', (await ocall(NOW + 61000)).status === 401);
  const orf = await R(db, 'POST', '/token', { now: NOW + 61000, body: { grant_type: 'refresh_token', refresh_token: ot.body.refresh_token, client_id: cid } });
  c('止めた人は合い言葉の取り直しもできない', orf.status === 400);
  store[U].status = 'active';
  c('戻したら、また使える', (await ocall(NOW + 62000)).status === 200);
  // 試し過ぎ
  for (let i = 0; i < 8; i++) await login('try@example.com', 'bad' + i);
  c('同じメールで8回間違えると止まる（9回目）', /15分/.test((await login('TRY@example.com', 'x')).body));
  c('ほかのメールは止まらない', /違います/.test((await login('try2@example.com', 'x')).body));
  c('15分たつとまた試せる', /違います/.test((await login('try@example.com', 'x', null, NOW + 901000)).body));
  for (let i = 0; i < 7; i++) await login('mako@example.com', 'bad');
  await login('mako@example.com', 'pw-ok');
  c('ログインできたら、間違えた数は0に戻る', /違います/.test((await login('mako@example.com', 'bad')).body));
  for (let i = 0; i < 60; i++) await login('ip' + i + '@example.com', 'x', { 'x-forwarded-for': i + '.1.1.1, 9.9.9.9' });
  c('同じ場所（IP の最後の1つ）から60回で止まる・ほかの場所は止まらない', /15分/.test((await login('ipz@example.com', 'x', { 'x-forwarded-for': '7.7.7.7, 9.9.9.9' })).body) && /違います/.test((await login('ipz@example.com', 'x', { 'x-forwarded-for': '9.9.9.9, 8.8.8.8' })).body));
  c('メール・IP はそのまま保存しない', !Object.keys(store).some((k) => /^mcpLimit/.test(k) && /@|9\.9/.test(k + JSON.stringify(store[k]))));
  // 空いている時間（12/18：10:00〜11:30 と 25:00〜27:00・合宿が終日。12/19 の夜中は前の日の 25〜27時でふさがる）
  Object.keys(store).filter((k) => k.indexOf('maps/' + OTHER + '/') === 0).forEach((k) => delete store[k]);
  const put = (o) => { store['maps/' + OTHER + '/events/' + o.id] = Object.assign({ type: 'event' }, o); };
  put({ id: 'f1', title: 'FT', date: '2026-12-18', time: '10:00', endTime: '11:30' }); put({ id: 'f2', title: '深夜', date: '2026-12-18', time: '25:00', endTime: '27:00' });
  put({ id: 'f3', title: '合宿', date: '2026-12-16', endDate: '2026-12-18', allDay: true }); put({ id: 'f4', title: '重なり', date: '2026-12-18', time: '11:00', endTime: '12:00' });
  put({ id: 'f5', title: '消した', date: '2026-12-18', time: '15:00', endTime: '16:00', deleted: true }); put({ id: 'f6', title: 'タスク', type: 'task', date: '2026-12-18', time: '15:00', done: false });
  const ff = async (a, now) => (await ocall(now || NOW + 63000, 'find_free_time', a)).body.result, fs = (d) => d.free.map((x) => x.start_time + '-' + x.end_time).join();
  const f1 = await ff({ from: '2026-12-18', to: '2026-12-19' });
  c('空き時間：予定（重なりも）を引いて出す・ToDo と消した予定は引かない', fs(f1.structuredContent.days[0]) === '09:00-10:00,12:00-22:00', fs(f1.structuredContent.days[0]));
  c('空き時間：終日の予定は横に書く・ユニオン予定が入っていないと書く', f1.structuredContent.days[0].all_day_events.join() === '合宿' && !f1.structuredContent.days[1].all_day_events.length && /ユニオン全体の予定は入っていません/.test(f1.content[0].text));
  const f2 = await ff({ from: '2026-12-19', to: '2026-12-19', day_start: '00:00', day_end: '05:00' });
  c('空き時間：前の日の 25〜27時は、次の日の夜中 1〜3時をふさぐ', fs(f2.structuredContent.days[0]) === '00:00-01:00,03:00-05:00', fs(f2.structuredContent.days[0]));
  const f3 = await ff({ from: '2026-12-18', to: '2026-12-18', buffer_minutes: 30, min_minutes: 120, day_end: '27:00' });
  c('空き時間：余裕と、何分以上', fs(f3.structuredContent.days[0]) === '12:30-24:30', fs(f3.structuredContent.days[0]));
  const f4 = await ff({ from: '2026-12-17', to: '2026-12-17' });
  c('空き時間：今日は、過ぎた時間を出さない（12:01→12:15から）', fs(f4.structuredContent.days[0]) === '12:15-22:00', fs(f4.structuredContent.days[0]));
  const fb = [await ff({ day_start: '22:00', day_end: '09:00' }), await ff({ min_minutes: 5 }), await ff({ buffer_minutes: 1.5 }), await ff({ from: '2026-12-01', to: '2027-02-01' })];
  c('空き時間：おかしい入れ方は断る', fb.every((r) => r.isError === true));
  // ── 日程表を送る（T-10）：下書きに置くだけ・カレンダーには入れない・使えるのはユニオン予定を入れられる人だけ ──
  const HW = { month: '2027-01', first_date: '2027-01-01', last_date: '2027-01-31', rows: [
    { date: '2027-01-21', content: '見本 TRIP' }, { date: '2027-01-05', content: '【見本 LANDING】\n日程の使い方①', time: '20:00-', sp: '見本 花子BD', mc: '見本', place: '見本スペース', online: true }, { date: '2027-01-04', content: '(見本-T)' }] };
  const send = async (a) => (await ocall(NOW + 63000, 'send_schedule', a || HW)).body.result, DK = 'maps/' + OTHER + '/meta/hwDraft';
  c('日程表：テストの人でなければ断る', (await send()).isError === true && !store[DK]);
  store['appConfig/features'].flags.hwimp = { on: false, testers: [OTHER] };
  c('日程表：ふつうの会員は断る（全員のカレンダーに関わるため）', /管理者と予定係だけ/.test((await send()).content[0].text) && !store[DK]);
  store['unions/見本ユニオン/meta/evEditors'] = { uids: [OTHER] };
  const nEv = Object.keys(store).filter((k) => /\/events\//.test(k)).length, sd = await send(), dr = store[DK];
  c('日程表：予定係は送れる・日付の順・アプリが読む形', !sd.isError && dr && dr.ym === '2027-01' && dr.rows.map((r) => r.d).join() === '1.4,1.5,1.21' && dr.rows[1].c === '【見本 LANDING】\n日程の使い方①' && dr.rows[1].on === '利用する' && dr.from === '2027-01-01' && dr.to === '2027-01-31', JSON.stringify(dr));
  c('日程表：予定にはまだ入れない・まだ入っていないと伝える', Object.keys(store).filter((k) => /\/events\//.test(k)).length === nEv && /まだカレンダーには入っていません/.test(sd.content[0].text));
  const hwBad = [{ month: '2027-1' }, { last_date: '2027-02-01' }, { rows: [] }, { rows: [{ date: '2027-02-01', content: 'x' }] }, { rows: [{ date: '2027-01-02', content: ' ' }] }].map((x) => Object.assign({}, HW, x));
  c('日程表：おかしい入れ方は断る（前に送った物は残る）', (await Promise.all(hwBad.map(send))).every((r) => r.isError === true) && store[DK].rows.length === 3);
  const cu = N._t.canUnion; delete store['unions/見本ユニオン/meta/evEditors'];
  store[U].role = 'admin'; const cu1 = await cu(db, OTHER); store[U].role = 'member'; const cu2 = await cu(db, OTHER); store['checkinUnions/見本ユニオン'] = { coreAdmins: [OTHER] }; const cu3 = await cu(db, OTHER);
  c('日程表：管理者・兼務の管理者も送れる', cu1 === true && cu2 === false && cu3 === true);
  // 設定の画面から：つながっているか・切る
  const app = (p, tok) => R(db, 'POST', p, { headers: tok ? { authorization: 'Bearer ' + tok } : {} });
  const pad = (u) => ('idtok-' + u).padEnd(24, '_');
  c('設定の画面：ログインの印が無い・違う時は 401', (await app('/app/status')).status === 401 && (await app('/app/disconnect', 'x'.repeat(30))).status === 401);
  const s1 = await app('/app/status', pad(OTHER));
  c('設定の画面：つながっている・アプリの場所だけに許す', s1.status === 200 && s1.body.connected === 1 && s1.headers['Access-Control-Allow-Origin'] === 'https://hktymc18.github.io', JSON.stringify(s1.body));
  const nM = Object.keys(store).filter((k) => /^mcpAuth/.test(k) && store[k].uid === MAKO).length;
  const s2 = await app('/app/disconnect', pad(OTHER));
  c('切る：その人の合い言葉が全部消え、すぐ 401・ほかの人はそのまま', s2.body.connected === 0 && (await ocall(NOW + 63000)).status === 401 && nM > 0 && Object.keys(store).filter((k) => /^mcpAuth/.test(k) && store[k].uid === MAKO).length === nM);
  // 掃除
  store['mcpClients/nc_old'] = { redirect_uris: [CB], exp: NOW - 1 }; store['mcpAuth/old'] = { kind: 'access', uid: MAKO, exp: NOW - 1 }; store['mcpAuth/live'] = { kind: 'access', uid: MAKO, exp: NOW + 1000 };
  await N._t.sweep(db, NOW);
  c('掃除：期限切れだけ消す・使っている接続は残す', !store['mcpClients/nc_old'] && !store['mcpAuth/old'] && !!store['mcpAuth/live'] && !!store['mcpClients/' + cid] && store['mcpClients/' + cid].exp === null);
  c('ログイン画面の説明：ToDo もできる・名前が Claude に渡る', /予定と ToDo を見る・足す・変える/.test(g.body) && /メンバーの名前も/.test(g.body) && !/できないこと：消す・ToDo/.test(g.body));
  // 小さい道具
  c('時刻：9:05→09:05・29:59 まで・30:00 はだめ', N._t.normTime('9:05') === '09:05' && N._t.normTime('29:59') === '29:59' && N._t.normTime('30:00') === null && N._t.normTime('10:60') === null);
  c('日本時間の今日', N._t.jstToday(Date.UTC(2026, 11, 17, 15, 30)) === '2026-12-18');
  console.log(fails ? 'NG ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + (e && e.stack)); process.exit(1); });

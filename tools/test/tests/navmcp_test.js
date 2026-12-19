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
  const cmp = { '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '==': (a, b) => a === b };
  const col = (p, fs) => ({ doc: (id) => ref(p + '/' + id), where: (f, op, v) => col(p, (fs || []).concat([[f, op, v]])),
    get: async () => { reads.n++; const docs = Object.keys(store).filter((k) => k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') < 0)
      .filter((k) => (fs || []).every(([f, op, v]) => store[k][f] !== undefined && cmp[op](store[k][f], v))).map(snap); return { docs }; } });
  const reads = { n: 0 };
  return { collection: (n) => col(n), reads };
}
const MAKO = N.ALLOWED[0], OTHER = 'uOther123';
const signIn = async (email, pw) => (email === 'mako@example.com' && pw === 'pw-ok' ? MAKO : (email === 'other@example.com' && pw === 'pw-ok' ? OTHER : null));
const NOW = Date.UTC(2026, 11, 17, 3, 0); // 2026-12-17 12:00 JST
const H = { host: 'navmcp-abc-an.a.run.app' }, BASE = 'https://navmcp-abc-an.a.run.app';
const R = (db, method, p, o) => N.handle(db, Object.assign({ method, path: p, headers: Object.assign({}, H, (o && o.headers) || {}), query: (o && o.query) || {}, body: o && o.body }), { now: (o && o.now) || NOW, signIn });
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
  c('使える人：オーナーの2人（馬越さん・北斗）だけ', N.ALLOWED.length === 2 && N.ALLOWED.indexOf('E4WT7EHai5c6WANUgASz42Euu1y1') >= 0 && N.ALLOWED.indexOf('j2DPDAccCygHmR9i5K3bTvHnH0V2') >= 0 && N.ALLOWED.indexOf(OTHER) < 0, JSON.stringify(N.ALLOWED));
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
  c('道具は予定と ToDo の「見る・足す・変える」だけ（消すは無い）', tl.body.result.tools.map((t) => t.name).join() === 'list_events,create_event,update_event,list_todos,create_todo,update_todo' && !tl.body.result.tools.some((t) => /delete|remove/.test(t.name)));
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
  // 小さい道具
  c('時刻：9:05→09:05・29:59 まで・30:00 はだめ', N._t.normTime('9:05') === '09:05' && N._t.normTime('29:59') === '29:59' && N._t.normTime('30:00') === null && N._t.normTime('10:60') === null);
  c('日本時間の今日', N._t.jstToday(Date.UTC(2026, 11, 17, 15, 30)) === '2026-12-18');
  console.log(fails ? 'NG ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + (e && e.stack)); process.exit(1); });

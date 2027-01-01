// にせの Firebase（compat の形の一部だけ）。window.__FAKE の架空データを返す。tools/test/myboo/shot.js から使う
(function () {
  var F = window.__FAKE || {};
  window.__CALLS = []; window.__DELETED = []; window.__WRITES = {}; window.__QUERIES = [];
  var docs = {};
  if (F.uid) {
    docs['users/' + F.uid] = F.user;
    if (F.access) docs['booAccess/' + F.uid] = F.access;
    if (F.memo) docs['booMemo/' + F.uid] = F.memo;
  }
  Object.keys(F.chars || {}).forEach(function (k) { docs['booChars/' + k] = F.chars[k]; });
  Object.keys(F.threads || {}).forEach(function (k) { docs['booThreads/' + k] = F.threads[k]; });
  function snap(p) { var d = docs[p]; return { id: p.split('/').pop(), exists: d !== undefined, data: function () { return d && JSON.parse(JSON.stringify(d)); } }; }
  var nid = 0;
  function docRef(col, id) {
    id = id || ('new' + (++nid)); var p = col + '/' + id;
    return { id: id, get: function () { return Promise.resolve(snap(p)); },
      set: function (d) { window.__WRITES[p] = d; docs[p] = d; return Promise.resolve(); },
      delete: function () { window.__DELETED.push(p); delete docs[p]; return Promise.resolve(); } };
  }
  function query(col, f, op, v) {
    return { get: function () {
      window.__QUERIES.push(col + (f ? '?' + f + op + v : ''));
      var out = Object.keys(docs).filter(function (p) { return p.indexOf(col + '/') === 0 && (!f || (docs[p] && docs[p][f] === v)); }).map(snap);
      return Promise.resolve({ docs: out });
    } };
  }
  var fs = { collection: function (col) { var q = query(col); q.doc = function (id) { return docRef(col, id); }; q.where = function (f, op, v) { return query(col, f, op, v); }; return q; }, useEmulator: function () {} };
  var left = 58;
  var fns = { useEmulator: function () {}, httpsCallable: function () { return function (data) {
    window.__CALLS.push(data);
    if (F.talkError) return Promise.reject({ code: 'resource-exhausted', message: F.talkError });
    if (data.op === 'hear') return Promise.resolve({ data: { text: '声で話した言葉です' } });
    if (data.op === 'speak' || data.op === 'sample') return Promise.resolve({ data: { audio: [window.__TONE, window.__TONE] } });
    if (data.op === 'script') return Promise.resolve({ data: { lines: docs['booChars/' + data.cid].prompt.split('【セリフ】')[1].split('\n').filter(function (l) { return /^\d+ /.test(l); }).map(function (l) { return l.replace(/^\d+ /, ''); }).map(function (t) { return { t: t, audio: window.__TONE }; }) } });
    if (data.op === 'memo') return Promise.resolve({ data: { memo: '' } });
    if (data.op === 'review') return Promise.resolve({ data: { summary: '相手の話をよく聞けていました', good: ['最初にお礼を言えた', '共感から入れた', '時間の目安を先に伝えた'], fix: ['自分の話が先に出た'], next: ['相手の言葉をくり返してから質問する'], left: --left } });
    return new Promise(function (ok) { setTimeout(function () { ok({ data: { reply: 'それで、具体的にはどんなところが変わったんですか？', left: --left, memo: '' } }); }, 200); });
  }; } };
  // 関数 booTurn のにせもの：本物と同じく、1行に1つの JSON を少しずつ返す。window.__TURN = 'away'（たどり着けない）・'cut'（途中で切れる）・'err'
  var realFetch = window.fetch;
  window.fetch = function (url, o) {
    if (!/\/booTurn$/.test(url)) return realFetch.apply(this, arguments);
    var d = JSON.parse(o.body), mode = F.talkError ? 'err' : window.__TURN, T = window.__TONE; window.__CALLS.push(Object.assign({ op: d.warm ? 'warm' : 'turn', url: url, ct: o.headers['content-type'] }, d));
    if (mode === 'away') return Promise.reject(new TypeError('Failed to fetch'));
    var ev = d.warm ? [{ k: 'warm', nods: d.nods ? [T, T, T] : undefined }]
      : mode === 'err' ? [{ k: 'err', code: 'resource-exhausted', message: F.talkError || '今日はここまでです' }]
      : [d.audio ? { k: 'heard', text: '声で話した言葉です' } : null, { k: 't', d: 'それで、' }, { k: 't', d: '具体的にはどんなところが変わったんですか？' }]
        .concat(d.voice ? [{ k: 'a', i: 1, a: T }, { k: 'a', i: 0, a: T }] : []).concat(mode === 'cut' ? [] : [{ k: 'done', reply: 'それで、具体的にはどんなところが変わったんですか？', left: d.warm ? 0 : --left, parts: d.voice ? 2 : 0, memoDue: false, voiceErr: '', ms: { read: 200, hear: 900, first: 1800, voice: 2300, think: 2600, all: 2900 } }]).filter(Boolean);
    var bytes = new TextEncoder().encode([{ k: 'open' }].concat(ev).map(function (x) { return JSON.stringify(x) + '\n'; }).join('')), at = 0;
    var body = new ReadableStream({ pull: function (c) { return new Promise(function (ok) { setTimeout(function () { if (at >= bytes.length) { c.close(); } else { var n = Math.max(37, Math.ceil(bytes.length / 12)); c.enqueue(bytes.slice(at, at + n)); at += n; } ok(); }, 20); }); } });   // 行や文字の途中でも切る
    return Promise.resolve(new Response(body, { status: 200 }));
  };
  var authO = { onAuthStateChanged: function (cb) { setTimeout(function () { cb(F.uid ? { uid: F.uid, email: 'mihon@example.com', getIdToken: function () { return Promise.resolve('tok'); } } : null); }, 10); },
    signInWithEmailAndPassword: function () { return Promise.reject({ code: 'auth/test' }); }, signOut: function () { return Promise.resolve(); }, useEmulator: function () {} };
  var firestore = function () { return fs; };
  firestore.FieldValue = { serverTimestamp: function () { return '__ts__'; } };
  window.firebase = { initializeApp: function () {}, auth: function () { return authO; }, firestore: firestore, app: function () { return { functions: function () { return fns; } }; } };
})();

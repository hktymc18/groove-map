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
  var authO = { onAuthStateChanged: function (cb) { setTimeout(function () { cb(F.uid ? { uid: F.uid, email: 'mihon@example.com' } : null); }, 10); },
    signInWithEmailAndPassword: function () { return Promise.reject({ code: 'auth/test' }); }, signOut: function () { return Promise.resolve(); }, useEmulator: function () {} };
  var firestore = function () { return fs; };
  firestore.FieldValue = { serverTimestamp: function () { return '__ts__'; } };
  window.firebase = { initializeApp: function () {}, auth: function () { return authO; }, firestore: firestore, app: function () { return { functions: function () { return fns; } }; } };
})();

// Firebase compat の最小スタブ（メモリ上のFirestore・ログイン済みオーナー）
(function () {
  var OWNER = window.__FBUID || 'j2DPDAccCygHmR9i5K3bTvHnH0V2';   // window.__FBUID で別の人としてログイン（既定はオーナー）
  var store = window.__FBDATA || {};
  store['users/' + OWNER] = store['users/' + OWNER] || { name: '山内北斗', org: '山内北斗', area: '福岡', union: 'GRANT', upRuby: 'テスト', upBd: 'テスト', unionSelectedV2: true, status: 'active', email: 't@example.com', privacy: { ver: '2026-10', at: '2026-10-01T00:00:00Z' } };
  // merge・update で FieldValue.delete()（このスタブでは undefined）の項目は消す（本物と同じ）
  // v176: 「a.b」の項目名（update の入れ子）と arrayUnion・arrayRemove も本物と同じに
  function mergeDel(old, d) {
    var o = cp(old || {}) || {};
    Object.keys(d || {}).forEach(function (k) {
      var v = d[k], ks = k.indexOf('.') > 0 ? k.split('.') : [k], t = o;
      for (var i = 0; i < ks.length - 1; i++) { if (!t[ks[i]] || typeof t[ks[i]] !== 'object') t[ks[i]] = {}; t = t[ks[i]]; }
      var last = ks[ks.length - 1];
      if (v === undefined) { delete t[last]; return; }
      if (v && v.__op === 'union') { var a = Array.isArray(t[last]) ? t[last].slice() : []; v.v.forEach(function (x) { if (a.indexOf(x) < 0) a.push(x); }); t[last] = a; return; }
      if (v && v.__op === 'remove') { t[last] = (Array.isArray(t[last]) ? t[last] : []).filter(function (x) { return v.v.indexOf(x) < 0; }); return; }
      t[last] = cp(v);
    });
    return o;
  }
  function cp(d) { return d === undefined ? undefined : JSON.parse(JSON.stringify(d)); }
  function snap(path) { var d = store[path]; return { exists: d !== undefined, id: path.split('/').pop(), data: function () { return cp(d); }, get: function (k) { return d ? d[k] : undefined; }, ref: docRef(path) }; }
  function docRef(path) {
    return { path: path, id: path.split('/').pop(),
      // テスト用: window.__FBGETFAIL（{ 正規表現: 回数 } ではなく { re, n }）に合う読み込みを、n 回だけ失敗させる（通信がまだつながっていない時の再現）
      get: function () { var f = window.__FBGETFAIL; if (f && f.n > 0 && f.re.test(path)) { f.n--; return Promise.reject(new Error('offline')); } var w = window.__FBGETDELAY; if (w && w.re.test(path)) return new Promise(function (r) { setTimeout(function () { r(snap(path)); }, w.ms); }); return Promise.resolve(snap(path)); },   // __FBGETDELAY = { re, ms }：合う読み込みを遅らせる
      set: function (d, o) {
        // テスト用: window.__FBLOG に書いた順を残す・window.__FBHOLD（正規表現）に合う書き込みは終わらない（通信が止まった時の再現）
        var hold = window.__FBHOLD && window.__FBHOLD.test(path), log = window.__FBLOG;
        if (log) log.push({ p: path, t: 'start' });
        if (hold) return new Promise(function () {});
        store[path] = (o && o.merge) ? mergeDel(store[path], d) : mergeDel({}, d);
        return new Promise(function (res) { setTimeout(function () { if (log) log.push({ p: path, t: 'end' }); res(); }, window.__FBDELAY || 0); });
      },
      update: function (d) { store[path] = mergeDel(store[path], d); return Promise.resolve(); },
      delete: function () { delete store[path]; return Promise.resolve(); },
      onSnapshot: function (a, b) { var cb = typeof a === 'function' ? a : b; setTimeout(function () { try { cb(snap(path)); } catch (e) {} }, 0); return function () {}; },
      collection: function (c) { return colRef(path + '/' + c); } };
  }
  function colRef(path) {
    var q = { path: path, id: path.split('/').pop(),
      doc: function (id) { return docRef(path + '/' + (id || ('x' + Math.random().toString(36).slice(2)))); },
      where: function () { return q; }, orderBy: function () { return q; }, limit: function () { return q; }, startAfter: function () { return q; }, limitToLast: function () { return q; },
      get: function () { var docs = Object.keys(store).filter(function (k) { return k.indexOf(path + '/') === 0 && k.slice(path.length + 1).indexOf('/') < 0; }).map(snap);
        return Promise.resolve({ docs: docs, empty: !docs.length, size: docs.length, forEach: function (f) { docs.forEach(f); }, docChanges: function () { return []; } }); },
      onSnapshot: function (a, b) { var cb = typeof a === 'function' ? a : b; q.get().then(function (s) { try { cb(s); } catch (e) {} }); return function () {}; },
      add: function (d) { var r = q.doc(); return r.set(d).then(function () { return r; }); } };
    return q;
  }
  var db = { collection: colRef, doc: docRef, settings: function () {}, enablePersistence: function () { return Promise.resolve(); },
    enableNetwork: function () { return Promise.resolve(); }, disableNetwork: function () { return Promise.resolve(); },
    batch: function () { var ops = []; return { set: function (r, d, o) { ops.push(function () { r.set(d, o); }); }, update: function (r, d) { ops.push(function () { r.update(d); }); }, delete: function (r) { ops.push(function () { r.delete(); }); }, commit: function () { ops.forEach(function (f) { f(); }); return Promise.resolve(); } }; },
    runTransaction: function (fn) { return fn({ get: function (r) { return r.get(); }, set: function (r, d, o) { r.set(d, o); }, update: function (r, d) { r.update(d); }, delete: function (r) { r.delete(); } }); } };
  var user = { uid: OWNER, email: 't@example.com', displayName: '山内北斗', getIdToken: function () { return Promise.resolve('x'); } };
  var authObj = { currentUser: user, onAuthStateChanged: function (cb) { setTimeout(function () { cb(user); }, 0); return function () {}; },
    signOut: function () { return Promise.resolve(); }, signInWithEmailAndPassword: function () { return Promise.resolve({ user: user }); },
    signInWithPopup: function () { return Promise.resolve({ user: user }); }, setPersistence: function () { return Promise.resolve(); },
    // v180: 匿名ログイン（お客さんの端末のひもづけ）。window.__FBANON で端末ごとの uid を変えられる。スタッフのログインは変えない
    // テスト用: window.__FBANONHOLD（回数）だけ、匿名ログインが終わらない（iPhone で止まった時の再現）
    signInAnonymously: function () { if (window.__FBANONHOLD > 0) { window.__FBANONHOLD--; return new Promise(function () {}); } return Promise.resolve({ user: { uid: window.__FBANON || 'anon-test', isAnonymous: true } }); } };
  var FV = { delete: function () { return undefined; }, serverTimestamp: function () { return new Date().toISOString(); }, arrayUnion: function () { return { __op: 'union', v: [].slice.call(arguments) }; }, arrayRemove: function () { return { __op: 'remove', v: [].slice.call(arguments) }; }, increment: function (n) { return n; } };
  window.firebase = { apps: [], initializeApp: function () { return {}; }, app: function () { return {}; },
    firestore: Object.assign(function () { return db; }, { FieldValue: FV, CACHE_SIZE_UNLIMITED: -1, Timestamp: { now: function () { return { toDate: function () { return new Date(); } }; }, fromDate: function (d) { return { toDate: function () { return d; } }; } } }),
    auth: Object.assign(function () { return authObj; }, { GoogleAuthProvider: function () {}, Auth: { Persistence: { LOCAL: 'local' } } }),
    messaging: Object.assign(function () { return { getToken: function () { return Promise.resolve(window.__FBMSG || ''); }, onMessage: function () {} }; }, { isSupported: function () { return !!window.__FBMSG; } }),   // window.__FBMSG＝通知の宛先（テスト用）
    functions: function () { return { httpsCallable: function () { return function () { return Promise.resolve({ data: {} }); }; } }; } };
})();

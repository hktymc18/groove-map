// v938（受付 v191）：HOME の「📊 今日の稼働」。稼働のお知らせの送り先・ユニオン管理者・リーダー・受付管理者だけに出す（架空データ）
const T = require('../lib/head.js')();
const { w, c, sleep, setWH, $ } = T;
T.run(async () => {
  T.login();
  setWH(390, 844);
  w.currentUser.union = 'UA';
  const col0 = w.db.collection;
  let UD = {}, reads = 0;
  w.db.collection = p => ({
    doc: id => ({ get: () => { reads++; return Promise.resolve({ id, exists: p === 'checkinUnions' && id === 'UA', data: () => JSON.parse(JSON.stringify(UD)) }); } }),
    get: () => Promise.resolve({ forEach: () => {} }),
    where: () => ({ get: () => Promise.resolve({ forEach: () => {} }), onSnapshot: () => () => {} })
  });
  const clear = () => { try { w.localStorage.removeItem('gm_kadou_' + w.currentUser.uid); } catch (e) {} w._kadouMe = null; };
  // ① 役割も送り先でもない人：出さない
  clear(); UD = { unionAdmins: ['x1'], leaders: [], admins: [] };
  w.switchView('menu'); await sleep(120); w.renderMenuHub(); await sleep(50);
  c('役割も送り先でもない人には「今日の稼働」を出さない', !/kadouOpen\(\)/.test(($('#view-menu') || {}).innerHTML || ''));
  // 1日1回だけ確かめる（端末に覚える）
  const r1 = reads; w.renderMenuHub(); w.renderMenuHub(); await sleep(50);
  c('ユニオンの設定を読むのは1日1回（端末に覚える）', reads === r1, reads + ' / ' + r1);
  // ② 稼働のお知らせの送り先：出す
  clear(); UD = { unionAdmins: [], leaders: [], admins: [], kadouNotify: { [w.currentUser.uid]: ['見本 上田'] } };
  w.renderMenuHub(); await sleep(120);
  c('稼働のお知らせの送り先には「📊 今日の稼働」を出す', /kadouOpen\(\)/.test(($('#view-menu') || {}).innerHTML || '') && /今日の稼働/.test(($('#view-menu') || {}).textContent || ''));
  // ③ リーダー（送り先でなくても）：出す
  clear(); UD = { leaders: [w.currentUser.uid] };
  w.renderMenuHub(); await sleep(120);
  c('リーダーにも出す', /kadouOpen\(\)/.test(($('#view-menu') || {}).innerHTML || ''));
  // ④ 押すと受付の #kadou を埋め込んで開く（今日・自分のユニオン）
  w.kadouOpen();
  const ov = w.document.getElementById('kadouOv'), ifr = ov && ov.querySelector('iframe');
  const d8 = w.evTodayYmd().replace(/-/g, '');
  c('押すと受付の #kadou=ユニオン_今日 を開く', ifr && ifr.getAttribute('src') === 'checkin/index.html#kadou=UA_' + d8 + '&th=' + (w.document.body.classList.contains('light') ? 'light' : 'dark'), ifr && ifr.getAttribute('src'));
  w.kadouClose();
  c('閉じる', !w.document.getElementById('kadouOv'));
  w.db.collection = col0;
  c('APP_JS_VERSION v938 以上', +(/APP_JS_VERSION = 'v(\d+)'/.exec(require('fs').readFileSync(require('path').join(__dirname, '../../../app.js'), 'utf8')) || [0, 0])[1] >= 938);
});

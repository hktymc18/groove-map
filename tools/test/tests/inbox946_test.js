// v946：届いた通知（ベル）。sw.js がためた通知（IndexedDB gmInbox）を、ベルから後で見られる。押すと通知と同じ画面。架空データ
const T = require('../lib/head.js')();
const { w, c, sleep, $, $$ } = T;
const fs = require('fs'), vm = require('vm'), path = require('path');
T.run(async () => {
  T.login();
  const now = w.Date.now();
  let store = [
    { id: 1, at: now - 5 * 60000, title: '📊 稼働のお知らせ', body: '見本 森系列 2/5人', tag: 'gm-kadou-見本ユニオン', url: 'https://hktymc18.github.io/groove-map/checkin/index.html#kadou=%E8%A6%8B%E6%9C%AC_20261208' },
    { id: 2, at: now - 3 * 3600000, title: '🔔 見本の予定', body: '20:00 から', tag: 'gm-e1', eventId: 'e1' },
    { id: 3, at: now - 26 * 3600000, title: '🧹 棚卸し', body: '見本 2人', tag: 'gm-inv', url: '' },
    { id: 4, at: now - 40 * 86400000, title: '古い通知', body: '', tag: '' }   // 30日より前は出さない
  ];
  w._ibAll = () => Promise.resolve(store.filter((x) => x.at >= w.Date.now() - 30 * 86400000).sort((a, b) => b.at - a.at));
  w._ibDb = () => Promise.resolve({ transaction: () => { const tx = { objectStore: () => ({ clear: () => { store = []; setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); } }) }; return tx; } });
  try { w.localStorage.removeItem('gm_ib_seen'); } catch (e) {}
  w.switchView('home'); await sleep(50);
  await w._ibRefresh(); await sleep(20);
  const bell = () => $('.home-bell,.ph-bell,.tdy-bell');
  c('まだ見ていない通知の数がベルに出る（3件・30日より古い物は数えない）', bell() && bell().querySelector('i.ib-c') && bell().querySelector('i.ib-c').textContent === '3', bell() && bell().innerHTML.slice(-80));
  c('ベルを押すと openBell（届いた通知）', /openBell\(\)/.test(bell().getAttribute('onclick')));
  w.openBell(); await sleep(40);
  const rows = $$('#bellOv .ib-r');
  c('届いた通知の一覧：新しい順に3件・古い物は出さない', rows.length === 3 && /稼働のお知らせ/.test(rows[0].textContent) && /棚卸し/.test(rows[2].textContent) && !/古い通知/.test($('#bellOv').textContent));
  c('まだ見ていない行は太字の印', rows.every((r) => r.classList.contains('nw')));
  c('時刻：5分前・3時間前・日付', /5分前/.test(rows[0].textContent) && /3時間前/.test(rows[1].textContent) && /\d+\/\d+ \d\d:\d\d/.test(rows[2].textContent));
  c('タブ：届いた通知・アップデート', $$('#bellOv .ib-tabs span').map((x) => x.textContent.replace(/\s/g, '')).join() === '届いた通知,アップデート');
  c('開いたら「見た」にする（ベルの数が消える）', !bell().querySelector('i.ib-c') && (+w.localStorage.getItem('gm_ib_seen')) >= now);
  w.localStorage.setItem('gm_ib_seen', '0');
  w.switchView('menu'); await sleep(50); await w._ibRefresh(); await sleep(20);
  c('スマホの HOME（入口の画面）にもベルがあり、まだ見ていない数が出る', !!$('.hm-bell') && /openBell/.test($('.hm-bell').getAttribute('onclick')) && $('.hm-bell i.ib-c') && $('.hm-bell i.ib-c').textContent === '3');
  w.openBell(); await sleep(30); await w._ibRefresh(); await sleep(20);
  c('開いている間に読み直しても、開いた時にまだ見ていなかった行の印は消えない', $$('#bellOv .ib-r.nw').length === 3);
  w.bellClose();
  console.log('=== 押した時 ===');
  const calls = [];
  const k0 = w.kadouOpen, e0 = w.gmOpenEventFromPush, f0 = w._ckFrameOpen;
  w.kadouOpen = (un, day) => calls.push('kadou:' + un + ':' + day);
  w.gmOpenEventFromPush = (id) => calls.push('ev:' + id);
  w._ckFrameOpen = (t, h) => calls.push('frame:' + h);
  w.ibOpen(1); w.openBell(); await sleep(30); w.ibOpen(2); w.openBell(); await sleep(30); w.ibOpen(3);
  c('稼働のお知らせ→その日のそのユニオンの稼働・予定→予定の画面・棚卸し→受付の棚卸し', calls.join() === 'kadou:見本:20261208,ev:e1,frame:inv', calls.join());
  c('押すとシートは閉じる', !$('#bellOv'));
  w.kadouOpen = k0; w.gmOpenEventFromPush = e0; w._ckFrameOpen = f0;
  console.log('=== 稼働の画面 ===');
  w.kadouOpen('見本ユニオン', '20261207'); await sleep(20);
  const fr = $('#kadouOv iframe');
  c('kadouOpen(ユニオン, 日)：その日の受付の稼働のページを開く（題は「📊 稼働」）', fr && /checkin\/index\.html#kadou=%E8%A6%8B%E6%9C%AC%E3%83%A6%E3%83%8B%E3%82%AA%E3%83%B3_20261207/.test(fr.getAttribute('src')) && / 稼働$/.test($('#kadouOv b').textContent), fr && fr.getAttribute('src'));
  w.kadouClose();
  console.log('=== すべて消す ===');
  w.confirm = () => true; w.openBell(); await sleep(30); w.ibClear(); await sleep(30);
  c('すべて消す：一覧が空になる・案内が出る', !$$('#bellOv .ib-r').length && /届いた通知はまだありません/.test($('#bellOv').textContent));
  w.bellClose();
  console.log('=== sw.js ===');
  const sw = fs.readFileSync(path.join(__dirname, '../../../sw.js'), 'utf8');
  c('sw.js：push を受けて gmInbox にためる・ページに知らせる', /addEventListener\('push'/.test(sw) && /indexedDB\.open\('gmInbox', 1\)/.test(sw) && /type: 'gmInbox'/.test(sw));
  c('sw.js：/checkin のネットワーク優先はそのまま', (sw.match(/url\.pathname\.indexOf\('\/checkin'\) >= 0/g) || []).length === 1);
  // sw.js の push の中身の取り出しを、IndexedDB の代わりで動かしてみる
  const L = [], posted = [];
  const fakeIdb = { open: () => { const rq = {}; setTimeout(() => { rq.result = { objectStoreNames: { contains: () => true }, transaction: () => { const tx = {}; const st = { add: (r) => L.push(Object.assign({ id: L.length + 1 }, r)), getAll: () => { const g = {}; setTimeout(() => { g.result = L.slice(); g.onsuccess && g.onsuccess(); setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); }, 0); return g; }, delete: () => {} }; tx.objectStore = () => st; return tx; } }; rq.onsuccess && rq.onsuccess(); }, 0); return rq; } };
  const handlers = {};
  const ctx = { self: { addEventListener: (k, f) => { handlers[k] = f; } }, importScripts: () => { throw new Error('offline'); }, indexedDB: fakeIdb, clients: { matchAll: () => Promise.resolve([{ postMessage: (m) => posted.push(m.type) }]) }, caches: {}, fetch: () => {}, Promise, Date, String, setTimeout, console };
  vm.createContext(ctx); vm.runInContext(sw, ctx);
  let wait = null;
  handlers.push({ data: { json: () => ({ notification: { title: '📊 稼働のお知らせ', body: '見本 2/5人', tag: 'gm-kadou-見本' }, data: { title: '📊 稼働のお知らせ', body: '見本 2/5人', url: 'https://x/checkin/index.html#kadou=見本_20261208' } }) }, waitUntil: (p) => { wait = p; } });
  await wait;
  c('sw.js：届いた通知の題・本文・tag・url を1件ためる・ページに知らせる', L.length === 1 && L[0].title === '📊 稼働のお知らせ' && L[0].tag === 'gm-kadou-見本' && /#kadou=見本_20261208/.test(L[0].url) && posted.join() === 'gmInbox', JSON.stringify(L));
});

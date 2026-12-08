// v947：利用状況のユニオンのランキング。使える人が10人以下のユニオンは「参考」として順位の外に出す（架空データ）
const T = require('../lib/head.js')();
const { w, c, sleep, $, $$, setWH } = T;
T.run(async () => {
  T.login(); setWH(390, 844);
  const day = (off) => new w.Date(w.Date.now() + 9 * 3600000 - off * 86400000).toISOString().slice(0, 10);
  const at = (min) => new w.Date(w.Date.now() - min * 60000).toISOString();
  const us = [];
  const add = (un, n, used) => { for (let i = 0; i < n; i++) us.push({ id: un + i, name: '見本 ' + un + i, union: un, status: 'active', early: true, lastSeenAt: i < used ? at(10) : '' }); };
  add('見本大', 11, 3); add('見本十', 10, 10); add('見本中', 12, 1);
  w._adminUsers = us; w._accA = { mode: 'early' };
  const stats = { days: [{ d: day(0), r: 100, nav: 1 }], at: at(1) };
  w.db = Object.assign({}, w.db, {
    doc: () => ({ get: () => Promise.resolve({ exists: true, data: () => JSON.parse(JSON.stringify(stats)) }) }),
    collection: () => ({ doc: () => ({ collection: () => { const q = { where: () => q, get: () => Promise.resolve({ forEach: () => {} }) }; return q; } }) })
  });
  c('参考にする人数は10人以下', w.US_UN_REF === 10);
  w.usOpen(); w.usTab('un'); await sleep(80);
  w.usUnM('open'); await sleep(30);
  const rows = $$('#usBody .usd-sc').map((x) => x.querySelector('.usd-rk').textContent + ':' + x.querySelector('.h b').textContent);
  c('11人・12人のユニオンは順位あり。10人のユニオンは「—」（開いた人の割合が100%でも順位に入れない）', rows.join() === '1:見本大,2:見本中,—:見本十', rows.join());
  const t = $('#usBody').textContent;
  c('見出し「参考（使える人が10人以下のユニオン・順位の外）」', /参考（使える人が10人以下のユニオン・順位の外）/.test(t));
  c('1位は順位のあるユニオンから（見本十 ではない）', /見本大開いた人の割合の1位/.test(t), t.slice(0, 200));
  w.usClose();
});

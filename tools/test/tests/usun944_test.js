// v944：利用状況に「ユニオン」のタブ。v945：利用%＝しっかり使った日（画面3回以上）の割合・画面を開いた総回数。ユニオンごとの利用%・使った時間・開いた回数・日数・読み取りのランキングと、詳しい中身（架空データ）
const T = require('../lib/head.js')();
const { w, c, sleep, $, $$, setWH } = T;
T.run(async () => {
  T.login(); setWH(390, 844);
  const day = (off) => new w.Date(w.Date.now() + 9 * 3600000 - off * 86400000).toISOString().slice(0, 10);
  const ymd = (off) => day(off).replace(/-/g, '');
  const at = (min) => new w.Date(w.Date.now() - min * 60000).toISOString();
  const U = (id, un, ls) => ({ id, name: '見本 ' + id, union: un, status: 'active', early: true, lastSeenAt: ls || '' });
  w._adminUsers = [
    U('a1', '見本A', at(3)), U('a2', '見本A', at(60)), U('a3', '見本A'), U('a4', '見本A'),     // 見本A：4人中2人
    U('b1', '見本B', at(5)), U('b2', '見本B', at(30)), U('b3', '見本B', at(90)),                // 見本B：3人中3人
    U('c1', '見本C', at(10)),                                                                  // 見本C：1人（参考）
    Object.assign(U('p1', '見本A', at(3)), { status: 'pending', early: false })                // 解放前は数えない
  ];
  w._accA = { mode: 'early' };
  const stats = { days: [{ d: day(1), r: 1000, nav: 5 }, { d: day(0), r: 500, nav: 5 }], at: at(1), err: '' };
  const R = {};
  const rec = (uid, o, sec, st, n, hr) => (R[ymd(o)] = R[ymd(o)] || []).push({ uid, app: 'nav', n, op: { '起動': st, current: st * 2 }, ts: { current: sec }, sec, hr: hr || { '20': sec }, by: { 'current|maps': n }, at: at(o * 1440) });
  rec('a1', 0, 3600, 4, 400); rec('a1', 1, 1800, 2, 200); rec('a2', 1, 600, 1, 100);
  rec('b1', 0, 300, 1, 50); rec('b2', 1, 300, 1, 50); rec('b3', 2, 300, 1, 50, { '09': 300 });
  rec('c1', 0, 7200, 9, 900);
  const reads = [];
  w.db = Object.assign({}, w.db, {
    doc: (p) => ({ get: () => { reads.push(p); return Promise.resolve({ exists: true, data: () => JSON.parse(JSON.stringify(stats)) }); } }),
    collection: (n) => ({ doc: (d) => ({ collection: (m) => { const q = (app) => ({ where: (k, op, v) => q(v), get: () => { reads.push(n + '/' + d + '/' + m); return Promise.resolve({ forEach: (f) => (R[d] || []).filter((x) => !app || x.app === app).forEach((x) => f({ data: () => JSON.parse(JSON.stringify(x)) })) }); } }); return q(''); } }) })
  });
  const bt = () => ($('#usBody') || {}).textContent || '';
  w.US_UN_REF = 2; // v947 から参考は「10人以下」。この試験は少ない人数のユニオンなので、ここだけ「2人以下」にする（10人の決まりは usref947_test）
  w.usOpen(); await sleep(60);
  const tabs = $$('#usHd .usd-tabs span').map((x) => x.textContent).join();
  c('タブに「ユニオン」（概要・画面・人・ユニオン・費用）', tabs === '概要,画面,人,ユニオン,費用', tabs);
  w.usTab('ppl'); await sleep(80); const r0 = reads.length;
  w.usTab('un'); await sleep(80);
  c('「人」タブと同じ記録を使う（読み取りは増えない）', reads.length === r0, r0 + ' → ' + reads.length);
  c('ユニオンのタブでは、上のユニオンの絞り込みは出さない', !$('#usHd select'));
  const order = () => $$('#usBody .usd-sc').map((x) => x.querySelector('.h b').textContent);
  console.log('=== 利用%（最初）＝しっかり使った日の割合 ===');
  // 記録のある日は3日。見本A：a1 が2日しっかり（画面8回・4回）→ 2／(4人×3日)＝17%。見本B：3人とも画面2回の日だけ → 0%
  c('利用%の高い順：見本A（17%）→ 見本B（0%）。見本C（1人）は順位なしの「参考」', order().join() === '見本A,見本B,見本C' && /参考（使える人が2人以下/.test(bt()) && $$('#usBody .usd-sc')[2].querySelector('.usd-rk').textContent === '—', order().join());
  c('ちらっと開いた日（画面2回）は利用%に入らないが、開いた人の割合には入る：見本B 利用0%・開いた人100%', /利用 0%・開いた人 100%（3／3人）/.test(bt()), bt().slice(0, 400));
  c('見本A：利用17%・開いた人50%（解放前の人は数えない）', /利用 17%・開いた人 50%（2／4人）/.test(bt()));
  c('全体の利用%（しっかり使った日 3／24）・開いた人の割合（6／8人）', /13%全体の利用%（しっかり使った日 3／24）/.test(bt()) && /75%開いた人の割合（6／8人）/.test(bt()), bt().slice(0, 300));
  w.usUnM('open'); await sleep(30);
  c('「開いた人の割合」で並べると、見本B（100%）が上', order()[0] === '見本B', order().join());
  w.usUnM('ops'); await sleep(30);
  c('画面を開いた総回数（1人あたり）：見本A（(8+4+2)÷4＝3.5回）が上', order()[0] === '見本A' && /3\.5回/.test(bt()), order().join());
  w.usUnM('rate');
  console.log('=== 使った時間（1人あたり）===');
  w.usUnM('sec'); await sleep(30);
  c('使った時間の1人あたり：見本A（6000秒÷4人＝25分）が 見本B（900秒÷3人＝5分）より上', order().slice(0, 2).join() === '見本A,見本B' && /見本A1?25分/.test(bt().replace(/\s/g, '')), order().join());
  w.usUnT('sum'); await sleep(30);
  c('合計に切りかえ：見本A 1時間40分', /1時間40分/.test(bt()));
  w.usUnT('per');
  w.usUnM('start'); await sleep(30);
  c('アプリを開いた回数（1人あたり）：見本A（7回÷4＝1.8回）', order()[0] === '見本A' && /1\.8回/.test(bt()) && /アプリを開いた回数/.test(bt()));
  w.usUnM('start'); await sleep(30);
  c('もう一度押すと逆の順', order()[0] === '見本B', order().join());
  w.usUnM('rate');
  console.log('=== 詳しい中身 ===');
  w.usUnWho('見本A'); await sleep(20);
  const dt = ($('#usDr') || {}).textContent || '';
  c('利用%・開いた人の割合・よく使う人・1人の画面の回数・時間・アプリを開いた回数・日数・読み取り', /17%利用%（しっかり使った日 2／12）/.test(dt) && /50%開いた人の割合（2／4人）/.test(dt) && /1人の画面を開いた回数/.test(dt) && /1人の時間/.test(dt) && /1人のアプリを開いた回数/.test(dt) && /1人の使った日数/.test(dt) && /1人の読み取り/.test(dt), dt.slice(0, 300));
  c('日ごと（開いた人・使った時間）と時間帯', /日ごと（開いた人・使った時間）/.test(dt) && /使った時間帯/.test(dt) && $$('#usDr .us-r3').length === 7);
  c('よく使う画面（MAP）・よく使う人（見本 a1 が先）', /よく使う画面画面開いた時間MAP14回/.test(dt) && dt.indexOf('見本 a1') < dt.indexOf('見本 a2'));
  c('使っていない人（a3・a4）', /使っていない人（2人）見本 a3・見本 a4/.test(dt), dt.slice(-200));
  $('#usDr .usd-link').click(); await sleep(60);
  c('「このユニオンの人を全員見る」で人のタブ（見本A に絞る）', w._ud.tab === 'ppl' && w._ud.un === '見本A' && !$('#usDr'));
  console.log('=== PC ===');
  setWH(1440, 900); w._ud.un = ''; w.usTab('un'); await sleep(60);
  const th = $$('#usBody table.usd-t')[0] ? $$('#usBody table.usd-t')[0].querySelectorAll('th').length : 0;
  c('PC は表（順位・ユニオン・選んだ数・利用%・開いた人の割合・よく使う人・画面の回数・時間・日数・アプリを開いた回数・読み取り）', th === 11, th);
  console.log('=== 受付 ===');
  w.usApp('ck'); w.usTab('un'); await sleep(40);
  c('受付・会員証は端末で数えるので、ユニオンごとは出さない（案内）', /ユニオンごとには出せません/.test(bt()));
  w.usClose();
});

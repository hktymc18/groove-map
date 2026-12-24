// v956：設定の「Claude との接続」（テスト中の人だけ・つながっているか・切る）。にせの通信・架空のデータ
const T = require('../lib/head.js')();
const { w, c, sleep, setWH, $ } = T;
T.run(async () => {
  T.login(); setWH(390, 844); w._uxSync && w._uxSync();
  const owner = w.currentUser, txt = () => ($('#setPg') || {}).textContent || '';
  const calls = []; let n = 1, fail = false;
  w.auth = { currentUser: { getIdToken: () => Promise.resolve('tok') } };
  w.fetch = (u, o) => { calls.push([u, o]); if (fail) return Promise.reject(new Error('x')); if (/disconnect/.test(u)) n = 0; return Promise.resolve({ ok: true, json: () => Promise.resolve({ connected: n, last: n ? '2026-12-24T01:00:00.000Z' : '' }) }); };
  w.confirm = () => true;
  c('新機能のテストの一覧にある', w.FEATURES.some((f) => f.k === 'mcp'));
  w._featCfg = {}; w.setOpen(); await sleep(20);
  c('オーナーはいつでも出る', /mcpOpen/.test($('#setPg').innerHTML));
  w.currentUser = { uid: 'uSample', name: '見本 花子', union: '見本' };
  w.setOpen(); await sleep(20);
  c('選ばれていない人には出ない・開けない', !/mcpOpen/.test(($('#setPg') || {}).innerHTML)); w.mcpOpen(); await sleep(20); c('（押しても通信しない）', calls.length === 0);
  w._featCfg = { mcp: { on: false, testers: ['uSample'] } }; w.setOpen(); await sleep(20);
  c('先に見られる人には「テスト中」付きで出る', /mcpOpen/.test($('#setPg').innerHTML) && /テスト中（開発メンバーだけ）/.test(txt()));
  w.mcpOpen(); await sleep(60);
  c('開くと、つながっているかを確かめる（ログインの印を付けて）', /つながっています/.test(txt()) && calls.length === 1 && /\/app\/status$/.test(calls[0][0]) && calls[0][1].headers.Authorization === 'Bearer tok');
  c('つなぐ URL（/mcp）・つなぎ方・名前が渡ることを書く', /run\.app\/mcp/.test(txt()) && /カスタムコネクタを追加/.test(txt()) && /メンバーの名前も/.test(txt()));
  w.mcpCut(); await sleep(60);
  c('切ると「つながっていません」・切るボタンも消える', /disconnect$/.test(calls[1][0]) && /つながっていません/.test(txt()) && !/接続を切る/.test(txt()));
  fail = true; w.mcpLoad(); await sleep(60);
  c('通信できない時は、そう書く（つながっていないとは言わない）', /確かめられませんでした/.test(txt()) && !/つながっていません/.test(txt()));
  w._featCfg = {}; w.setOpen(); w.currentUser = owner;
});

// 🎧 NAVIGATOR pod（/pod/）を、エミュレータ（Auth・Firestore・Storage）と本物のブラウザで通しで確かめる（架空のデータだけ）
//   運ぶ人：CSV の取り込み → 音声のまとめて入れる → 聞ける人の付け外し → 記録
//   会員：一覧（第1回だけ開く）→ 再生（早送り・速さの変更が戻される）→ 9割で聞き終わり → テスト（間違い→点数だけ、全部正解→合格）→ 次の回が開く
//   聞ける人でない人・退会の人：入口で止まる
// 実行（リポジトリの一番上で。firebase-tools・@firebase/rules-unit-testing・firebase は NODE_PATH の場所に）：
//   echo '{"firestore":{"rules":"firestore.rules"},"storage":{"rules":"storage.rules"},"emulators":{"auth":{"port":9099},"firestore":{"port":8080},"storage":{"port":9199}}}' > firebase.emu.tmp.json
//   npx firebase emulators:exec --config firebase.emu.tmp.json --only auth,firestore,storage --project demo-pod "node tools/test/pod/pod_e2e.js"; rm firebase.emu.tmp.json
//   画面写真は tools/test/out/pod/*.png
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc } = require('firebase/firestore');
const ROOT = path.join(__dirname, '../../..'), OUT = path.join(ROOT, 'tools/test/out/pod');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 架空の音声（20秒の mp3。Playwright の Chromium は AAC を再生できないので mp3）
const { execSync } = require('child_process');
for (const i of [1, 2]) {
  const f = path.join(OUT, '架空の回' + i + '.mp3');
  if (!fs.existsSync(f)) execSync('ffmpeg -loglevel error -y -f lavfi -i "sine=frequency=' + (300 * i) + ':duration=20" -ac 1 -b:a 32k "' + f + '"');
}
// 架空の問題（正解は「〇〇の答え」、ほかは「ちがう」）
const rows = [['シリーズ', '回', '完成名', '問題番号', '問題', '選択肢1', '選択肢2', '選択肢3', '正解の番号']];
for (const [ser, no, title] of [['ナギ編（架空）', 1, '架空の回1'], ['ナギ編（架空）', 2, '架空の回2'], ['ユイ編（架空）', 1, '架空のユイ1']]) {
  for (let q = 1; q <= 5; q++) {
    const ans = ((q + no) % 3) + 1, ch = [1, 2, 3].map((k) => (k === ans ? title + '問題' + q + 'の答え' : 'ちがう' + q + '-' + k));
    rows.push([ser, String(no), title, String(q), title + 'の問題' + q + '：正しいのは？', ...ch, String(ans)]);
  }
}
fs.writeFileSync(path.join(OUT, 'qs.csv'), '﻿' + rows.map((r) => r.map((x) => /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x).join(',')).join('\r\n'));

// リポジトリを配る小さなサーバ
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(8766, '127.0.0.1');

// ルールを外して1件読む（withSecurityRulesDisabled は戻り値を返さないので、外の変数に入れる）
async function adminGet(env, p) { let v; await env.withSecurityRulesDisabled(async (cx) => { const d = await getDoc(doc(cx.firestore(), p)); v = d.exists() ? d.data() : undefined; }); return v; }
async function signUp(email) {
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'test-pass-1', returnSecureToken: true }) });
  return (await r.json()).localId;
}

(async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-pod',
    firestore: { rules: fs.readFileSync(path.join(ROOT, 'firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
    storage: { rules: fs.readFileSync(path.join(ROOT, 'storage.rules'), 'utf8'), host: '127.0.0.1', port: 9199 } });
  await env.clearFirestore(); await env.clearStorage();
  await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-pod/accounts', { method: 'DELETE' });
  const U = {};
  for (const k of ['mgr', 'me', 'wait', 'off']) U[k] = await signUp(k + '@example.test');
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    const nm = { mgr: '架空 運ぶ人', me: '架空 聞く人', wait: '架空 待つ人', off: '架空 退会した人' };
    for (const k of Object.keys(U)) await setDoc(doc(d, 'users/' + U[k]), { name: nm[k], union: '架空ユニオン', email: k + '@example.test', status: k === 'off' ? 'disabled' : 'active' });
    await setDoc(doc(d, 'podAccess/' + U.mgr), { name: nm.mgr, mgr: true });
    await setDoc(doc(d, 'podAccess/' + U.off), { name: nm.off, mgr: false });
  });

  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const open = async (who) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    // Firebase の SDK（gstatic）は、npm の firebase に入っている同じ形の物で代える（この環境から gstatic へ出られないことがあるため）
    await pg.route(/www\.gstatic\.com\/firebasejs\/[^/]+\/(.+\.js)$/, (rt) => {
      const f = path.join(path.dirname(require.resolve('firebase/package.json')), rt.request().url().split('/').pop());
      rt.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) });
    });
    pg.on('pageerror', (e) => console.log('  [pageerror]', e.message));
    pg.on('console', (m) => { if (process.env.DEBUG || m.type() === 'warning' || m.type() === 'error') console.log('  [console]', m.type(), m.text().slice(0, 300)); });
    await pg.goto('http://127.0.0.1:8766/pod/?emu=1');
    await pg.fill('#li-mail', who + '@example.test'); await pg.fill('#li-pass', 'test-pass-1');
    await pg.click('[data-act=login]');
    await pg.waitForFunction(() => !/読み込み中/.test(document.getElementById('app').textContent) && !document.getElementById('li-mail'), null, { timeout: 15000 });
    return pg;
  };
  const shot = (pg, n) => pg.screenshot({ path: path.join(OUT, n + '.png') });

  // ---- 運ぶ人 ----
  let pg = await open('mgr');
  const t0 = await pg.textContent('#app'); c('運ぶ人：最初は「まだ音声がありません」', /まだ音声がありません/.test(t0)); if (!/まだ音声/.test(t0)) console.log('  画面：', t0.slice(0, 200));
  await pg.click('[data-act=go][data-h="#/admin"]');
  await pg.setInputFiles('#csv', path.join(OUT, 'qs.csv'));
  await pg.waitForSelector('pre.log');
  const log = await pg.textContent('pre.log');
  c('CSV の下見：シリーズ2・回3・問題15', /シリーズ 2/.test(log) && /回 3/.test(log) && /問題 15/.test(log));
  await shot(pg, '10_admin_csv');
  await pg.click('[data-act=csvgo]');
  await pg.waitForFunction(() => document.querySelectorAll('#adm table.t tr').length >= 5, null, { timeout: 10000 });
  c('取り込むと、シリーズごとに回が並ぶ', /ナギ編（架空）/.test(await pg.textContent('#adm')) && /ユイ編（架空）/.test(await pg.textContent('#adm')));
  // 日本語のファイル名は、パスで渡すとこの Playwright では入らないので、名前と中身で渡す
  const mp3 = (n) => ({ name: n, mimeType: 'audio/mpeg', buffer: fs.readFileSync(path.join(OUT, n)) });
  await pg.setInputFiles('#aufiles', [mp3('架空の回1.mp3'), mp3('架空の回2.mp3')]);
  await pg.waitForSelector('select[data-act=aupick]', { timeout: 8000 }).catch(async (e) => { await shot(pg, 'err_aufiles'); throw e; });
  const picks = await pg.$$eval('select[data-act=aupick]', (L) => L.map((s) => s.value));
  c('ファイル名と完成名で、回が自動で選ばれる', picks.length === 2 && /-001$/.test(picks[0]) && /-002$/.test(picks[1]));
  await pg.click('[data-act=auup]');
  await pg.waitForFunction(() => !document.querySelector('[data-act=auup]') && document.querySelectorAll('.sw.on[data-act=pub]').length === 2, null, { timeout: 20000 });
  c('音声を入れた2回が公開になる（ユイ編は音声なしのまま）', (await pg.$$('.sw.on[data-act=pub]')).length === 2);
  await shot(pg, '11_admin_eps');
  await pg.click('[data-act=go][data-h="#/admin/people"]');
  await pg.waitForSelector('#pq');
  await shot(pg, '12_admin_people');
  const row = await pg.$('tr:has-text("架空 聞く人") [data-act=acc]');
  await row.click();
  await pg.waitForFunction(() => /聞ける人：3人/.test(document.getElementById('adm').textContent), null, { timeout: 8000 });
  c('運ぶ人が「聞く人」を聞ける人にできる', !!(await adminGet(env, 'podAccess/' + U.me)));
  await pg.close();

  // ---- 聞ける人でない人・退会した人 ----
  pg = await open('wait');
  c('聞ける人でない人は「試験中」で止まる', /試験中/.test(await pg.textContent('#app')));
  await shot(pg, '20_gate_wait');
  await pg.close();
  pg = await open('off');
  c('退会（無効）の人は「このアカウントでは使えません」', /使えません/.test(await pg.textContent('#app')));
  await pg.close();

  // ---- 会員 ----
  pg = await open('me');
  const home = await pg.textContent('#app');
  c('会員：一覧に2回（音声のある回だけ）', (await pg.$$('.ep')).length === 2);
  c('第1回は開いていて、第2回は鍵', (await pg.$$('.ep.lock')).length === 1 && /前の回のテストに合格すると開きます/.test(home));
  await shot(pg, '30_home');
  await pg.click('.resume .pbtn');
  await pg.waitForFunction(() => { const a = document.getElementById('au'); return a.currentTime > 2; }, null, { timeout: 15000 });
  await pg.evaluate(() => { document.getElementById('au').currentTime = 15; });
  await sleep(600);
  c('1回目は先へ飛ばせない（15秒へ動かしても戻る）', await pg.evaluate(() => document.getElementById('au').currentTime < 8));
  await pg.evaluate(() => { document.getElementById('au').playbackRate = 2; });
  await sleep(300);
  c('1回目は速さを変えられない', await pg.evaluate(() => document.getElementById('au').playbackRate === 1));
  c('速さのボタンは押せない', await pg.$eval('#pl-rate', (b) => b.disabled));
  await pg.click('#pl-back');
  await sleep(300);
  c('巻き戻しはできる', await pg.evaluate(() => document.getElementById('au').currentTime < 3));
  await pg.click('.ep:not(.lock)');
  await shot(pg, '31_ep_first');
  await pg.waitForFunction(() => /聞き終わりました/.test(document.getElementById('toast').textContent), null, { timeout: 40000 });
  c('9割聞くと「聞き終わり」', true);
  await sleep(500);
  c('聞き終わると速さを変えられる', await pg.$eval('#pl-rate', (b) => !b.disabled));
  await shot(pg, '32_ep_heard');
  const p1 = await adminGet(env, 'podProg/' + U.me + '_' + picks[0]);
  c('記録に「聞き終わり」が残る', p1 && p1.heardAt && p1.far >= 17);
  if (!(p1 && p1.heardAt && p1.far >= 17)) console.log('  記録：', JSON.stringify(p1));

  // テスト：1問わざと間違える
  const answer = async (wrongQ) => {
    await pg.click('[data-act=test]');
    await pg.waitForSelector('.q');
    c('5問出る', (await pg.$$('.q')).length === 5);
    // 選ぶたびに画面を描き直すので、毎回 i 番目の問題を探し直す
    for (let i = 0; i < 5; i++) {
      const q = pg.locator('.q').nth(i);
      const n = Number(((await q.locator('.qt').textContent()).match(/問題(\d)/) || [])[1]);
      const want = n === wrongQ ? 'ちがう' : 'の答え';
      await q.locator('.ch', { hasText: want }).first().click();
    }
    await pg.click('[data-act=submit]');
    await pg.waitForSelector('.result', { timeout: 15000 });
  };
  const order1 = await (async () => { await pg.click('[data-act=test]'); await pg.waitForSelector('.q'); const o = await pg.$$eval('.q .qt', (L) => L.map((e) => e.textContent).join('|')); await pg.click('.back'); return o; })();
  await answer(3);
  const res1 = await pg.textContent('.result');
  c('1問まちがい：点数だけ出る（4 / 5）', /4\s*\/\s*5/.test(res1));
  c('どれが違ったかは出さない', !/問題3|ちがう/.test(res1));
  await shot(pg, '33_test_fail');
  await pg.click('[data-act=test]');
  await pg.waitForSelector('.q');
  const order2 = await pg.$$eval('.q .qt', (L) => L.map((e) => e.textContent).join('|'));
  await shot(pg, '34_test');
  await pg.click('.back');
  await answer(0);
  c('全部正解で合格', /合格/.test(await pg.textContent('.result')));
  await shot(pg, '35_test_pass');
  const p2 = await adminGet(env, 'podProg/' + U.me + '_' + picks[0]);
  c('記録に合格・回数（2回）・点数（5）が残る', p2 && p2.passedAt && p2.tries === 2 && p2.score === 5);
  await pg.click('[data-act=go]');
  await pg.waitForSelector('[data-act=play]');
  c('合格すると次の回が開く', !/前の回の確認テストに5問全部正解すると/.test(await pg.textContent('#app')));
  await pg.click('.back');
  await shot(pg, '36_home_after');
  c('一覧でも第2回が開いている', (await pg.$$('.ep.lock')).length === 0);
  await pg.close();

  // ---- 運ぶ人：記録 ----
  pg = await open('mgr');
  await pg.click('[data-act=go][data-h="#/admin"]');
  await pg.click('[data-act=go][data-h="#/admin/rec"]');
  await pg.waitForFunction(() => /受けた/.test(document.getElementById('adm').textContent), null, { timeout: 10000 });
  c('記録に「聞く人」の合格が出る', /架空 聞く人[\s\S]*第1回まで合格/.test(await pg.textContent('#adm')));
  await shot(pg, '13_admin_rec');
  await pg.close();

  await browser.close(); srv.close(); await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

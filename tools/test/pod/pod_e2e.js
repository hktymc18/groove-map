// 🎧 NAVIGATOR pod（/pod/）を、エミュレータ（Auth・Firestore・Storage）と本物のブラウザで通しで確かめる（架空のデータだけ）
//   運ぶ人：音声だけで取り込む（ファイル名からシリーズ・回・タイトル）→ シリーズの名前・並び・回の並べ替え・移動・削除
//           → 回の中で問題を作る → 問題CSV（任意。別名で合わせる）→ 聞ける人 → 記録
//   会員：鍵なし（どの回も最初から聞ける）／問題のある回は聞き終わるとテスト（間違い→点数だけ、全部正解→合格）
//         1回目は早送り・速さの変更が戻される
//   聞ける人でない人・退会の人：入口で止まる
// 実行：bash tools/test/pod/run.sh e2e（画面写真は tools/test/out/pod/*.png）
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const { doc, setDoc, getDoc, getDocs, collection } = require('firebase/firestore');
const ROOT = path.join(__dirname, '../../..'), OUT = path.join(ROOT, 'tools/test/out/pod');
fs.mkdirSync(OUT, { recursive: true });
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 架空の音声（20秒の mp3。Playwright の Chromium は AAC を再生できないので mp3）
const { execSync } = require('child_process');
const AUD = ['テスト編01_架空の回1.mp3', 'テスト編02_架空の回2.mp3', 'テスト編03_架空の回3.mp3', '別編01_べつの回.mp3'];
AUD.forEach((n, i) => {
  const f = path.join(OUT, 'a' + i + '.mp3');
  if (!fs.existsSync(f)) execSync('ffmpeg -loglevel error -y -f lavfi -i "sine=frequency=' + (300 + 100 * i) + ':duration=20" -ac 1 -b:a 32k "' + f + '"');
});
// 日本語のファイル名は、パスで渡すとこの Playwright では入らないので、名前と中身で渡す
const mp3 = (i, name) => ({ name: name || AUD[i], mimeType: 'audio/mpeg', buffer: fs.readFileSync(path.join(OUT, 'a' + i + '.mp3')) });
// 問題 CSV（シリーズは「テスト編」＝名前を変えた後の別名で合わせる。第3回だけ＋合わない行）
const rows = [['シリーズ', '回', '完成名', '問題番号', '問題', '選択肢1', '選択肢2', '選択肢3', '正解の番号']];
for (let q = 1; q <= 5; q++) rows.push(['テスト編', '3', '架空の回3', String(q), '回3の問題' + q, '回3答え' + q, 'ちがう', 'ちがう2', '1']);
for (let q = 1; q <= 5; q++) rows.push(['ないシリーズ', '1', 'x', String(q), 'x' + q, 'a', 'b', 'c', '2']);
fs.writeFileSync(path.join(OUT, 'qs.csv'), '﻿' + rows.map((r) => r.join(',')).join('\r\n'));

// リポジトリを配る小さなサーバ
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(8766, '127.0.0.1');

// ルールを外して読む（withSecurityRulesDisabled は戻り値を返さないので、外の変数に入れる）
async function adminGet(env, p) { let v; await env.withSecurityRulesDisabled(async (cx) => { const d = await getDoc(doc(cx.firestore(), p)); v = d.exists() ? d.data() : undefined; }); return v; }
async function adminList(env, col) { let v; await env.withSecurityRulesDisabled(async (cx) => { v = (await getDocs(collection(cx.firestore(), col))).docs.map((d) => Object.assign({ id: d.id }, d.data())); }); return v; }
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
  const dialogs = [];   // prompt に入れる答え（無い時は既定のまま）。confirm はすべて OK
  const open = async (who) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    // Firebase の SDK（gstatic）は、npm の firebase に入っている同じ形の物で代える（この環境から gstatic へ出られないことがあるため）
    await pg.route(/www\.gstatic\.com\/firebasejs\/[^/]+\/(.+\.js)$/, (rt) => {
      const f = path.join(path.dirname(require.resolve('firebase/package.json')), rt.request().url().split('/').pop());
      rt.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) });
    });
    pg.on('pageerror', (e) => console.log('  [pageerror]', e.message));
    pg.on('console', (m) => { if (m.type() === 'error') console.log('  [console]', m.type(), m.text().slice(0, 300)); });
    pg.on('dialog', (d) => { pg._dialogs = (pg._dialogs || 0) + 1; d.type() === 'prompt' ? d.accept(dialogs.length ? dialogs.shift() : d.defaultValue()) : d.accept(); });
    await pg.goto('http://127.0.0.1:8766/pod/?emu=1');
    await pg.waitForSelector('#li-mail');
    if (who === 'wait') await pg.screenshot({ path: path.join(OUT, '01_login.png') });
    await pg.fill('#li-mail', who + '@example.test'); await pg.fill('#li-pass', 'test-pass-1');
    await pg.click('[data-act=login]');
    await pg.waitForFunction(() => !/読み込み中/.test(document.getElementById('app').textContent) && !document.getElementById('li-mail'), null, { timeout: 15000 });
    return pg;
  };
  const shot = (pg, n) => pg.screenshot({ path: path.join(OUT, n + '.png'), fullPage: !!/^1/.test(n) });
  const admText = (pg) => pg.textContent('#app');
  const eps = async () => (await adminList(env, 'podEps')).sort((a, b) => (a.sid + a.no).localeCompare(b.sid + b.no));

  // ---- 運ぶ人：音声だけで取り込む ----
  let pg = await open('mgr');
  c('運ぶ人：最初は「まだ音声がありません」', /まだ音声がありません/.test(await pg.textContent('#app')));
  await pg.click('[data-act=go][data-h="#/admin"]');
  await pg.setInputFiles('#aufiles', AUD.map((n, i) => mp3(i)));
  await pg.waitForSelector('[data-up=ser]');
  const prev = await pg.$$eval('[data-up]', (L) => L.map((x) => x.value));
  c('ファイル名から シリーズ・回・タイトル を読み取る', prev.join('|') === 'テスト編|1|架空の回1|テスト編|2|架空の回2|テスト編|3|架空の回3|別編|1|べつの回');
  c('下見では全部「新しい回」', (await pg.$$('.tag.new')).length === 4);
  await shot(pg, '10_admin_upload');
  await pg.click('[data-act=upgo]');
  await pg.waitForFunction(() => /4本 入れました/.test(document.getElementById('toast').textContent), null, { timeout: 30000 });
  let E = await eps();
  c('問題なしで、シリーズ2つ・回4つができる', E.length === 4 && new Set(E.map((e) => e.sid)).size === 2 && E.every((e) => e.path && e.qn === 0 && e.pub === true));
  const t1 = E.find((e) => e.title === '架空の回1'), t2 = E.find((e) => e.title === '架空の回2'), t3 = E.find((e) => e.title === '架空の回3'), bt = E.find((e) => e.title === 'べつの回');
  c('前の回のつながりが付く（1→2→3）', t1.prev === '' && t2.prev === t1.id && t3.prev === t2.id && bt.prev === '');
  c('回の ID は番号に頼らない', !/-00\d$/.test(t1.id));
  await shot(pg, '11_admin_eps');

  // シリーズの名前を変える（前の名前は別名として残る）
  const sidT = t1.sid, sidB = bt.sid;
  dialogs.push('ナギ編（架空）');
  await pg.click('[data-act=sren][data-id="' + sidT + '"]');
  await pg.waitForFunction(() => /ナギ編（架空）/.test(document.getElementById('adm').textContent));
  const sT = await adminGet(env, 'podSeries/' + sidT);
  c('シリーズの名前を変えられる・前の名前は別名に残る', sT.title === 'ナギ編（架空）' && sT.alias.includes('テスト編'));
  // シリーズの並び
  await pg.click('[data-act=sup][data-id="' + sidB + '"]');
  await pg.waitForFunction(() => document.querySelector('#adm .card + .card b').textContent === '別編');
  c('シリーズの順番を変えられる（別編が上へ）', (await adminGet(env, 'podSeries/' + sidB)).order === 1 && (await adminGet(env, 'podSeries/' + sidT)).order === 2);
  await pg.click('[data-act=sdown][data-id="' + sidB + '"]');
  await sleep(500);
  // 回の並べ替え：2と3を入れ替える → 戻す
  await pg.click('[data-act=reord][data-id="' + sidT + '"]');
  await pg.click('[data-act=rdown][data-i="1"]');
  await shot(pg, '12_admin_reorder');
  await pg.click('[data-act=rsave]');
  await pg.waitForFunction(() => /順番を保存しました/.test(document.getElementById('toast').textContent));
  E = await eps();
  const g = (id) => E.find((e) => e.id === id);
  c('並べ替えで番号と前の回が付け直される（1→3→2）', g(t3.id).no === 2 && g(t2.id).no === 3 && g(t3.id).prev === t1.id && g(t2.id).prev === t3.id);
  await pg.click('[data-act=reord][data-id="' + sidT + '"]');
  await pg.click('[data-act=rdown][data-i="1"]');
  await pg.click('[data-act=rsave]');
  await sleep(800);
  E = await eps();
  c('並べ替えを戻せる（1→2→3）', g(t2.id).no === 2 && g(t3.id).no === 3 && g(t2.id).prev === t1.id && g(t3.id).prev === t2.id);

  // 回の編集：タイトル・シリーズの移動 → 削除 → 空のシリーズを削除
  await pg.click('[data-act=go][data-h="#/admin/ep/' + bt.id + '"]');
  await pg.fill('#ed-title', 'べつの回（改）');
  await pg.selectOption('#ed-ser', sidT);
  await pg.evaluate(() => { document.getElementById('toast').textContent = ''; });
  await pg.click('[data-act=edsave]');
  await pg.waitForFunction(() => /保存しました/.test(document.getElementById('toast').textContent));
  let b2 = await adminGet(env, 'podEps/' + bt.id);
  c('回のタイトルとシリーズを変えられる（移したシリーズの最後＝第4回）', b2.title === 'べつの回（改）' && b2.sid === sidT && b2.no === 4 && b2.prev === t3.id);
  await shot(pg, '13_admin_ep');
  await pg.click('[data-act=epdel]');
  await pg.waitForFunction(() => /削除しました/.test(document.getElementById('toast').textContent));
  c('回を削除できる（確認は2回）', !(await adminGet(env, 'podEps/' + bt.id)));
  await pg.click('[data-act=sdel][data-id="' + sidB + '"]');
  await pg.waitForFunction((id) => !document.querySelector('[data-act=sdel][data-id="' + id + '"]'), sidB);
  c('空のシリーズを削除できる', !(await adminGet(env, 'podSeries/' + sidB)));

  // 回の中で問題を作る（第2回）
  await pg.click('[data-act=go][data-h="#/admin/ep/' + t2.id + '"]');
  await pg.waitForFunction(() => /架空の回2/.test((document.getElementById('ed-title') || {}).value || ''));
  c('問題の無い回は「問題がありません」', /この回には問題がありません/.test(await admText(pg)));
  await pg.click('[data-act=qnew]');
  for (let i = 0; i < 5; i++) {
    await pg.fill('[data-qf=q][data-i="' + i + '"]', '回2の問題' + (i + 1));
    for (let j = 0; j < 3; j++) await pg.fill('[data-qf=c][data-i="' + i + '"][data-j="' + j + '"]', j === (i % 3) ? '回2答え' + (i + 1) : 'ちがう' + (i + 1) + '-' + j);
    if (i < 4) await pg.check('[data-qf=a][data-i="' + i + '"][value="' + (i % 3) + '"]');
  }
  await pg.click('[data-act=qsave]');
  c('正解が無い問題は保存できない', /Q5/.test(await pg.textContent('#q-err')));
  await pg.check('[data-qf=a][data-i="4"][value="1"]');
  await shot(pg, '14_admin_qedit');
  await pg.evaluate(() => { document.getElementById('toast').textContent = ''; });
  await pg.click('[data-act=qsave]');
  await pg.waitForFunction(() => /問題を保存しました/.test(document.getElementById('toast').textContent));
  const k2 = await adminGet(env, 'podKeys/' + t2.id), e2 = await adminGet(env, 'podEps/' + t2.id);
  c('問題と正解が保存される（正解は別の場所）', e2.qn === 5 && e2.qs.length === 5 && !('a' in e2.qs[0]) && JSON.stringify(k2.a) === '[0,1,2,0,1]');
  await pg.waitForFunction(() => /✓ 回2答え1/.test(document.getElementById('app').textContent), null, { timeout: 5000 }).catch(() => {});
  c('保存した問題と正解が見られる', /✓ 回2答え1/.test(await admText(pg)));

  // 音声の差し替え：前の名前（テスト編）のファイル名でも同じ回に合う
  await pg.click('[data-act=go][data-h="#/admin"]');
  await pg.setInputFiles('#aufiles', [mp3(0)]);
  await pg.waitForSelector('[data-up=ser]');
  c('前のシリーズ名のファイルは「差し替え」になる', (await pg.$$('.tag.heard')).length === 1);
  await pg.click('[data-act=upclear]');

  // 問題 CSV（任意）：別名で合う回だけに入れる
  await pg.click('#adm details summary');
  await pg.setInputFiles('#csv', path.join(OUT, 'qs.csv'));
  await pg.waitForSelector('pre.log');
  const log = await pg.textContent('pre.log');
  c('CSV：合う回1・合わない回1（合わない行は入れない）', /合う 1/.test(log) && /合わない 1/.test(log) && /ないシリーズ 第1回/.test(log));
  await shot(pg, '15_admin_csv');
  await pg.click('[data-act=csvgo]');
  await pg.waitForFunction(() => /問題を入れました/.test(document.getElementById('toast').textContent));
  c('CSV の問題が第3回に入る（回は増えない）', (await adminGet(env, 'podEps/' + t3.id)).qn === 5 && (await eps()).length === 3);

  // 聞ける人
  await pg.click('[data-act=go][data-h="#/admin/people"]');
  await pg.waitForSelector('#pq');
  // 探す欄で日本語の変換ができる（変換中に欄が作り直されない・確定したら絞り込む）
  await pg.evaluate(() => { window.__pq = document.getElementById('pq'); });
  await pg.focus('#pq');
  const cdp = await pg.context().newCDPSession(pg);
  await cdp.send('Input.imeSetComposition', { text: 'きく', selectionStart: 2, selectionEnd: 2 });
  await sleep(300);
  c('探す欄：変換中に欄が作り直されない', await pg.evaluate(() => document.getElementById('pq') === window.__pq && document.activeElement === window.__pq));
  await cdp.send('Input.insertText', { text: '聞く' });
  await pg.waitForFunction(() => document.querySelectorAll('#plist tr').length === 2, null, { timeout: 5000 }).catch(() => {});
  c('探す欄：確定した「聞く」で絞り込める', await pg.evaluate(() => document.getElementById('pq').value === '聞く' && document.querySelectorAll('#plist tr').length === 2 && /架空 聞く人/.test(document.getElementById('plist').textContent)));
  await shot(pg, '17_admin_people');
  await (await pg.$('tr:has-text("架空 聞く人") [data-act=acc]')).click();
  await pg.waitForFunction(() => /聞ける人：3人/.test(document.getElementById('adm').textContent), null, { timeout: 8000 });
  c('運ぶ人が「聞く人」を聞ける人にできる', !!(await adminGet(env, 'podAccess/' + U.me)));
  await pg.close();

  // ---- 聞ける人でない人・退会した人 ----
  pg = await open('wait');
  c('聞ける人でない人は「試験中」で止まる', /試験中/.test(await pg.textContent('#app')));
  await pg.close();
  pg = await open('off');
  c('退会（無効）の人は「このアカウントでは使えません」', /使えません/.test(await pg.textContent('#app')));
  await pg.close();

  // ---- 会員 ----
  pg = await open('me');
  const home = await pg.textContent('#app');
  c('会員：一覧に3回', (await pg.$$('.ep')).length === 3);
  c('鍵なし：どの回にも鍵が付いていない', (await pg.$$('.ep.lock')).length === 0 && !/開きます|🔒/.test(home));
  await shot(pg, '30_home');
  // 第3回から聞き始められる（ルールも通る＝記録が残る）
  await pg.locator('.ep').nth(2).click();
  await pg.waitForSelector('button.back');
  await pg.click('.card [data-act=play]');
  await pg.waitForFunction(() => /架空の回3/.test(document.getElementById('pl-ttl').textContent) && document.getElementById('au').currentTime > 1.5, null, { timeout: 15000 });
  await pg.click('#pl-toggle');
  let p3 = null;
  for (let i = 0; i < 20 && !p3; i++) { await sleep(500); p3 = await adminGet(env, 'podProg/' + U.me + '_' + t3.id); }
  c('鍵なし：第1回を聞く前に第3回を聞ける（記録も残る）', !!p3);
  await pg.click('.back');
  await pg.locator('.ep').nth(0).click();
  await pg.waitForSelector('button.back');
  await pg.click('.card [data-act=play]');
  await pg.waitForFunction(() => document.getElementById('au').currentTime > 2, null, { timeout: 15000 });
  await pg.evaluate(() => { document.getElementById('au').currentTime = 15; });
  await sleep(600);
  c('1回目は先へ飛ばせない（15秒へ動かしても戻る）', await pg.evaluate(() => document.getElementById('au').currentTime < 8));
  await pg.evaluate(() => { document.getElementById('au').playbackRate = 2; });
  await sleep(300);
  c('1回目は速さを変えられない', await pg.evaluate(() => document.getElementById('au').playbackRate === 1));
  await pg.click('#pl-back');
  await sleep(300);
  c('巻き戻しはできる', await pg.evaluate(() => document.getElementById('au').currentTime < 3));
  c('問題の無い回には確認テストの欄が無い', !/確認テスト/.test(await pg.textContent('#app')));
  await shot(pg, '31_ep_notest');
  await pg.waitForFunction(() => /^聞き終わりました$/.test(document.getElementById('toast').textContent.trim()), null, { timeout: 40000 });
  c('問題の無い回：9割聞くと「聞き終わりました」', true);
  await pg.click('.back');
  await pg.waitForFunction(() => /架空の回2/.test((document.querySelector('.resume') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
  c('次は第2回をすすめる', /架空の回2/.test(await pg.textContent('.resume')));
  await shot(pg, '32_home_after1');
  c('再生ボタンは橙（続きからの丸・再生の帯の大きいボタン）', await pg.evaluate(() => {
    const bg = q => { const el = document.querySelector(q); return el ? getComputedStyle(el).backgroundColor : ''; };
    return bg('.resume .pbtn') === 'rgb(252, 124, 1)' && bg('#pl-toggle') === 'rgb(252, 124, 1)';
  }));
  c('タグの色：聞いた回は「聞いた」（ピンク）・途中の回は「途中」（オレンジ）・まだの回は NEW（青）', await pg.evaluate(() => {
    const t = [...document.querySelectorAll('.ep .tag')].map((x) => x.className + ':' + x.textContent);
    const bg = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).backgroundColor : ''; };
    return t.some((x) => /done:聞いた/.test(x)) && t.some((x) => /mid:途中/.test(x)) && t.some((x) => /new:NEW/.test(x))
      && bg('.ep .tag.done') === 'rgb(241, 192, 192)' && bg('.ep .tag.mid') === 'rgb(252, 124, 1)' && bg('.ep .tag.new') === 'rgb(77, 181, 254)';
  }));

  // 第2回（問題あり）：連続再生（既定は ON）で、第1回が終わると自動で始まる
  c('連続再生のボタンは最初 ON', /連続再生 ON/.test(await pg.textContent('#pl-auto')));
  await pg.waitForFunction(() => /架空の回2/.test(document.getElementById('pl-ttl').textContent) && !document.getElementById('au').paused && document.getElementById('au').currentTime > 1, null, { timeout: 20000 }).catch(() => {});
  c('連続再生：第1回が終わると第2回が自動で始まる', await pg.evaluate(() => /架空の回2/.test(document.getElementById('pl-ttl').textContent) && !document.getElementById('au').paused));
  await shot(pg, '36_autonext');
  await pg.$eval('#pl-auto', (b) => b.click());   // 画面の下はエミュレータの注意書きが重なるので、直接押す
  c('連続再生を OFF にできる（端末に覚える）', /連続再生 OFF/.test(await pg.textContent('#pl-auto')) && await pg.evaluate(() => localStorage.getItem('pod-auto') === '0'));
  await pg.waitForFunction(() => /確認テストを受けられます/.test(document.getElementById('toast').textContent), null, { timeout: 40000 });
  c('問題のある回：9割聞くと「確認テストを受けられます」', true);
  await pg.waitForFunction(() => document.getElementById('au').ended, null, { timeout: 15000 }).catch(() => {});
  await sleep(1500);
  c('連続再生 OFF：終わっても次の回へ進まない', await pg.evaluate(() => /架空の回2/.test(document.getElementById('pl-ttl').textContent) && document.getElementById('au').paused));
  await pg.click('.ep:has-text("架空の回2")');
  const answer = async (wrongQ) => {
    await pg.click('[data-act=test]');
    await pg.waitForSelector('.q');
    for (let i = 0; i < 5; i++) {
      const q = pg.locator('.q').nth(i);
      const n = Number(((await q.locator('.qt').textContent()).match(/問題(\d)/) || [])[1]);
      await q.locator('.ch', { hasText: n === wrongQ ? 'ちがう' : '答え' }).first().click();
    }
    if (wrongQ === 0) {
      await shot(pg, '34_test_picked');
      c('選んだ答えは黄（文字は黒）', await pg.evaluate(() => { const el = document.querySelector('.ch.on'); const cs = el && getComputedStyle(el); return !!cs && cs.backgroundColor === 'rgb(248, 212, 74)' && cs.color === 'rgb(0, 0, 0)'; }));
    }
    await pg.click('[data-act=submit]');
    await pg.waitForSelector('.result', { timeout: 15000 });
  };
  await answer(3);
  const res1 = await pg.textContent('.result');
  c('1問まちがい：点数だけ出る（4 / 5）', /4\s*\/\s*5/.test(res1) && !/問題3|ちがう/.test(res1));
  await shot(pg, '33_test_fail');
  await pg.click('.back');
  await answer(0);
  c('全部正解で合格', /合格/.test(await pg.textContent('.result')));
  c('合格！は濃い橙・次の回へは空色（文字は黒）', await pg.evaluate(() => {
    const big = document.querySelector('.result .big.pass'), nx = document.querySelector('.result .btn.next');
    return !!big && !!nx && getComputedStyle(big).color === 'rgb(234, 97, 5)'
      && getComputedStyle(nx).backgroundColor === 'rgb(77, 181, 254)' && getComputedStyle(nx).color === 'rgb(0, 0, 0)';
  }));
  await shot(pg, '34_test_pass');
  const p2 = await adminGet(env, 'podProg/' + U.me + '_' + t2.id);
  c('記録に合格・回数（2回）・点数（5）が残る', p2 && p2.passedAt && p2.tries === 2 && p2.score === 5);
  await pg.click('[data-act=go]');
  await pg.click('.back');
  await pg.waitForFunction(() => /合格/.test(document.getElementById('app').textContent), null, { timeout: 5000 }).catch(() => {});
  c('一覧に「合格」が出る', /合格/.test(await pg.textContent('#app')));
  c('合格のタグは珊瑚色（文字は黒）', await pg.evaluate(() => { const el = document.querySelector('#app .tag.pass'); const cs = el && getComputedStyle(el); return !!cs && cs.backgroundColor === 'rgb(240, 128, 120)' && cs.color === 'rgb(0, 0, 0)'; }));
  await shot(pg, '35_home_after2');
  await pg.close();

  // ---- 運ぶ人：記録 ----
  pg = await open('mgr');
  await pg.click('[data-act=go][data-h="#/admin"]');
  await pg.click('[data-act=go][data-h="#/admin/rec"]');
  await pg.waitForFunction(() => /受けた/.test(document.getElementById('adm').textContent), null, { timeout: 10000 });
  c('記録に「聞く人」が第2回まで進んだと出る', /架空 聞く人[\s\S]*ナギ編（架空） 第2回まで/.test(await pg.textContent('#adm')));
  await shot(pg, '16_admin_rec');
  await pg.close();

  await browser.close(); srv.close(); await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

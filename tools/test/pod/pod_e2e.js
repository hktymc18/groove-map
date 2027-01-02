// 🎧 NAVIGATOR pod（/pod/）を、エミュレータ（Auth・Firestore・Storage）と本物のブラウザで通しで確かめる（架空のデータだけ）
//   運ぶ人：音声だけで取り込む（ファイル名からシリーズ・回・タイトル）→ シリーズの名前・並び・回の並べ替え・移動・削除
//           → 回の中で問題を作る → 問題CSV（任意。別名で合わせる）→ 聞ける人 → 記録
//   会員：鍵なし（どの回も最初から聞ける）／問題のある回は聞き終わるとテスト（間違い→点数だけ、全部正解→合格）
//         1回目は早送り・速さの変更が戻される
//   聞ける人でない人・退会の人：入口で止まる
//   🔒 タイトルで解禁：シリーズを BR 以上にする → タイトルなしの人は題名と鍵だけ → 受付の名簿で BR → 聞ける → ルビー以上 → また鍵 → テスターで全部
//      前の形（podEps.path）は、運ぶ人が開くと podSrc に移る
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
    pg._aud = [];   // 証明書付きで音声を取りに行った回数（開いた時の先読みの確かめ）
    pg.on('request', (rq) => { if (/alt=media/.test(rq.url()) && /^Firebase /.test(rq.headers().authorization || '')) pg._aud.push(rq.url()); });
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
  c('問題なしで、シリーズ2つ・回4つができる', E.length === 4 && new Set(E.map((e) => e.sid)).size === 2 && E.every((e) => e.au === true && !e.path && e.qn === 0 && e.pub === true));
  const S0 = await adminList(env, 'podSrc');
  c('音声の場所は回（だれでも読める）ではなく podSrc に入る（段階 0）', S0.length === 4 && S0.every((x) => /^pod\//.test(x.path) && x.lv === 0));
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
  c('差し替えの行に「聞いた記録・問題・公開はそのまま残ります」と出る', /聞いた記録・問題・公開はそのまま残ります/.test(await pg.textContent('.uprow')));
  await pg.click('[data-act=upclear]');
  // 番号だけ同じでタイトルがちがう：勝手に上書きしない。差し替えるか新しい回にするかを選ぶまで入れられない
  await pg.setInputFiles('#aufiles', [mp3(1, 'テスト編02_ちがうタイトル.mp3')]);
  await pg.waitForSelector('[data-up=ser]');
  c('番号だけ同じ回：⚠ と選ぶボタンが出て、選ぶまで入れられない', !!(await pg.$('.clash')) && /第2回「架空の回2」と番号が同じ/.test(await pg.textContent('.clash')) && await pg.$eval('[data-act=upgo]', (b) => b.disabled));
  await shot(pg, '19_admin_clash');
  await pg.click('[data-act=uppick][data-v=new]');
  c('「新しい回として最後に足す」を選ぶと入れられる', await pg.$eval('[data-act=upgo]', (b) => !b.disabled) && /新しい回/.test(await pg.textContent('.uprow')));
  await pg.click('[data-act=uppick][data-v=rep]');
  c('「この回を差し替える」を選ぶと「差し替え」になる', /差し替え/.test(await pg.textContent('.uprow')) && await pg.$eval('[data-act=upgo]', (b) => !b.disabled));
  await pg.click('[data-act=upclear]');
  c('選んだだけでは何も変わらない（回は3つ・第2回のタイトルはそのまま）', (await eps()).length === 3 && (await adminGet(env, 'podEps/' + t2.id)).title === '架空の回2');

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
  let home = await pg.textContent('#app');
  c('入口はシリーズの1行ずつの一覧（回は並べない）', (await pg.$$('.sr')).length === 1 && (await pg.$$('.ep')).length === 0 && /ナギ編（架空）/.test(home) && /0 \/ 3/.test(home));
  c('入口の行に NEW の数が出る', /NEW 3/.test(await pg.textContent('.sr')));
  await shot(pg, '30_home');
  await pg.click('.sr:has-text("ナギ編")'); await pg.waitForSelector('.sh');
  c('シリーズのページ：そのシリーズの回が3つ・今のシリーズが切り替えの帯で黒', (await pg.$$('.ep')).length === 3 && (await pg.$$('.chip.on')).length === 1);
  c('鍵なし：どの回にも鍵が付いていない', (await pg.$$('.ep.lock')).length === 0 && !/開きます|🔒/.test(await pg.textContent('#app')));
  await shot(pg, '30b_series');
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
  c('音声は端末の中だけの URL（blob:）で流す（人に渡せるダウンロード URL は使わない）', await pg.evaluate(() => /^blob:/.test(document.getElementById('au').src)));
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
  await pg.waitForSelector('.sh');
  c('回の画面の「‹」はシリーズのページへ戻る', /ナギ編（架空）/.test(await pg.textContent('.sh')));
  c('シリーズのページ：途中の回（第3回）があれば「このシリーズを続きから」はその回', await pg.evaluate(() => { const b = document.querySelector('.btn.play[data-act=play]'); return !!b && epById(b.dataset.id).title === '架空の回3' && /続きから/.test(b.textContent); }));
  await pg.click('[data-act=unheard][data-v="1"]');
  c('「まだ聞いていない回だけ」で、聞き終わった回を隠す（端末に覚える）', (await pg.$$('.ep')).length === 2 && await pg.evaluate(() => localStorage.getItem('pod-unheard') === '1'));
  await pg.click('[data-act=unheard][data-v="0"]');
  c('タグの色：聞いた回は「聞いた」（ピンク）・途中の回は「途中」（オレンジ）・まだの回は NEW（青）', await pg.evaluate(() => {
    const t = [...document.querySelectorAll('.ep .tag')].map((x) => x.className + ':' + x.textContent);
    const bg = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).backgroundColor : ''; };
    return t.some((x) => /done:聞いた/.test(x)) && t.some((x) => /mid:途中/.test(x)) && t.some((x) => /new:NEW/.test(x))
      && bg('.ep .tag.done') === 'rgb(241, 192, 192)' && bg('.ep .tag.mid') === 'rgb(252, 124, 1)' && bg('.ep .tag.new') === 'rgb(77, 181, 254)';
  }));
  await pg.click('.back');
  await pg.waitForFunction(() => /架空の回2/.test((document.querySelector('.resume') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
  c('次は第2回をすすめる', /架空の回2/.test(await pg.textContent('.resume')));
  c('入口の行に「途中」と聞いた数が出る', /1 \/ 3/.test(await pg.textContent('.sr')) && /途中/.test(await pg.textContent('.sr')));
  await shot(pg, '32_home_after1');
  c('再生ボタンは橙（続きからの丸・再生の帯の大きいボタン）', await pg.evaluate(() => {
    const bg = q => { const el = document.querySelector(q); return el ? getComputedStyle(el).backgroundColor : ''; };
    return bg('.resume .pbtn') === 'rgb(252, 124, 1)' && bg('#pl-toggle') === 'rgb(252, 124, 1)';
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
  await pg.click('.sr:has-text("ナギ編")'); await pg.waitForSelector('.sh');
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
  // 音声の差し替え：聞き終わった回（第1回）と途中の回（第3回）を入れ替える
  const pBefore = await adminGet(env, 'podProg/' + U.me + '_' + t1.id), p3Before = await adminGet(env, 'podProg/' + U.me + '_' + t3.id);
  await pg.click('[data-act=go][data-h="#/admin/eps"]');
  await pg.setInputFiles('#aufiles', [mp3(0), mp3(2)]);
  await pg.waitForSelector('[data-up=ser]');
  c('差し替え：2本とも「差し替え」', (await pg.$$('.uprow .tag.heard')).length === 2 && !(await pg.$('.clash')));
  await pg.click('[data-act=upgo]');
  await pg.waitForFunction(() => /2本 入れました/.test(document.getElementById('toast').textContent), null, { timeout: 30000 });
  const r1 = await adminGet(env, 'podEps/' + t1.id);
  c('差し替えた回に差し替えた日（repAt）が付き、回は増えない', !!r1.repAt && (await eps()).length === 3);
  c('管理画面の回の行に「差し替え」の日が出る', /\d+\/\d+ 差し替え/.test(await pg.textContent('#adm')));
  await pg.close();
  pg = await open('me');
  await pg.click('.sr:has-text("ナギ編")'); await pg.waitForSelector('.sh');
  const tagOf = (t) => pg.evaluate((t) => { const r = [...document.querySelectorAll('.ep')].find((e) => e.textContent.includes(t)); return r ? r.querySelector('.tag').textContent : ''; }, t);
  c('差し替えても、聞き終わった回は「聞いた」のまま（記録も消えない）', await tagOf('架空の回1') === '聞いた' && !!(await adminGet(env, 'podProg/' + U.me + '_' + t1.id)).heardAt && !!pBefore.heardAt);
  c('差し替えても、合格した回は「合格」のまま', await tagOf('架空の回2') === '合格');
  c('途中まで聞いていた回は、差し替えたあと最初から（「途中」でなくなる）', !!p3Before && (p3Before.pos > 0 || p3Before.far > 0) && await tagOf('架空の回3') === 'NEW' && await pg.evaluate((id) => resumePos(epById(id)) === 0, t3.id));
  await pg.close();

  // ---- 🔒 タイトルで解禁 ----
  pg = await open('mgr');
  await pg.click('[data-act=go][data-h="#/admin"]');
  // BR 用のシリーズを、音声を入れて作る
  await pg.setInputFiles('#aufiles', [mp3(3, 'BR編01_BRの回.mp3')]);
  await pg.waitForSelector('[data-up=ser]');
  await pg.click('[data-act=upgo]');
  await pg.waitForFunction(() => /1本 入れました/.test(document.getElementById('toast').textContent), null, { timeout: 30000 });
  const br = (await eps()).find((e) => e.title === 'BRの回'), sidR = br.sid;
  await pg.selectOption('select[data-act=slv][data-id="' + sidR + '"]', '1');
  await pg.waitForFunction(() => /BR 以上聞けます/.test(document.getElementById('toast').textContent), null, { timeout: 10000 }).catch(() => {});
  const sB = await adminGet(env, 'podSeries/' + sidR), eB = await adminGet(env, 'podEps/' + br.id), srcB = await adminGet(env, 'podSrc/' + br.id);
  c('運ぶ人：シリーズを「BR 以上」にできる（回・音声の場所の段階もそろう）', sB.lv === 1 && eB.lv === 1 && srcB.lv === 1);
  await pg.click('[data-act=snum][data-id="' + sidR + '"]');
  await sleep(800);
  c('運ぶ人：番号を出さない設定にできる', (await adminGet(env, 'podSeries/' + sidR)).nonum === true);
  await shot(pg, '17_admin_lv');
  await pg.close();

  pg = await open('me');
  home = await pg.textContent("#app");
  c('入口：BR 以上のシリーズは「BR 以上」の見出しの下に🔒で出る', /BR 以上/.test(home) && /BR編/.test(home) && (await pg.$$('.sr.locked .tag.lock')).length === 1);
  c('開いた時の先読みは、🔒の回を選ばない', await pg.evaluate(() => { const e = warmTarget(); return !e || !isLocked(e); }));
  c('自分のタイトルが出る（紐付いていない）', /あなたのタイトル：なし（受付の名簿と紐付いていません）/.test(home));
  await shot(pg, '40_home_locked');
  await pg.click('.sr:has-text("BR編")'); await pg.waitForSelector('.sh');
  c('🔒のシリーズのページ：題名と🔒・タイトルの案内だけ（続きからのボタンは出ない）', /BRの回/.test(await pg.textContent('#app')) && /BRになったら聞ける/.test(await pg.textContent('#app')) && /BR 以上 の人が聞けます/.test(await pg.textContent('.rule')) && !(await pg.$('.btn.play')));
  await shot(pg, '40b_series_locked');
  await pg.click('.ep:has-text("BRの回")');
  await pg.waitForSelector('.card');
  c('鍵の回を開いても、再生ボタンは出ない', !(await pg.$('[data-act=play]')) && /BR 以上の人が聞けます/.test(await pg.textContent('#app')));
  await shot(pg, '41_ep_locked');
  c('ルール：タイトルが足りない人は、音声の場所を読めない', await pg.evaluate(async (id) => { try { await firebase.firestore().collection('podSrc').doc(id).get(); return false; } catch (e) { return e.code === 'permission-denied'; } }, br.id));
  await pg.close();

  // 受付の名簿と紐付け、タイトルを BR に（受付管理者が付ける想定）
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'checkinMembers/T-ME'), { no: 'T-ME', name: '架空 聞く人', union: '架空ユニオン', cardTitle: 'BR' });
    await setDoc(doc(d, 'users/' + U.me), { ckNo: 'T-ME' }, { merge: true });
  });
  pg = await open('me');
  home = await pg.textContent('#app');
  c('受付の名簿で BR：BR の回が開く', !/BRになったら聞ける/.test(home) && (await pg.$$('.tag.lock')).length === 0 && /あなたのタイトル：BR/.test(home));
  await pg.click('.sr:has-text("BR編")'); await pg.waitForSelector('.sh');
  c('番号を出さないシリーズは「・」', await pg.evaluate(() => [...document.querySelectorAll('.ep')].some((e) => /BRの回/.test(e.textContent) && e.querySelector('.no').textContent === '・')));
  await pg.click('.ep:has-text("BRの回")');
  await pg.click('[data-act=play]');
  await pg.waitForFunction(() => { const a = document.getElementById('au'); return a.src && !a.paused && a.currentTime > 0.5; }, null, { timeout: 15000 }).catch(() => {});
  c('BR の回も blob: で流す', await pg.evaluate(() => /^blob:/.test(document.getElementById('au').src)));
  c('BR の回を再生できる', await pg.evaluate(() => { const a = document.getElementById('au'); return !!a.src && a.currentTime > 0.5; }));
  await shot(pg, '42_ep_br_open');
  await pg.close();

  // シリーズをルビー以上に上げると、BR の人にはまた鍵
  await env.withSecurityRulesDisabled(async (cx) => {
    const d = cx.firestore();
    await setDoc(doc(d, 'podSeries/' + sidR), { lv: 2 }, { merge: true });
    await setDoc(doc(d, 'podEps/' + br.id), { lv: 2 }, { merge: true });
    await setDoc(doc(d, 'podSrc/' + br.id), { lv: 2 }, { merge: true });
  });
  pg = await open('me');
  c('ルビー以上のシリーズは、BR の人には🔒（ルビー）', /ルビー以上/.test(await pg.textContent('#app')) && /🔒 ルビー/.test(await pg.textContent('.sr.locked')));
  await pg.click('.sr:has-text("BR編")'); await pg.waitForSelector('.sh');
  c('ルビー以上の回は、BR の人には🔒（ルビーになったら聞ける）', /ルビーになったら聞ける/.test(await pg.textContent('#app')));
  await pg.close();

  // テスター：タイトルに関係なく全部
  pg = await open('mgr');
  await pg.click('[data-act=go][data-h="#/admin"]');
  await pg.click('[data-act=go][data-h="#/admin/people"]');
  await pg.waitForSelector('#plist [data-act=tester]');
  await pg.waitForFunction(() => /開く回：(BRまで（BR）|？)/.test(document.getElementById('plist').textContent), null, { timeout: 8000 }).catch(() => {});
  c('聞ける人の一覧に、受付のタイトルでの判定が出る（BRまで）', /開く回：BRまで（BR）/.test(await pg.textContent('#plist')));
  await pg.click('[data-act=tester][data-id="' + U.me + '"]');
  await pg.waitForSelector('[data-act=tester][data-id="' + U.me + '"].on', { timeout: 8000 }).catch(() => {});
  c('運ぶ人：テスターを付けられる', (await adminGet(env, 'podAccess/' + U.me)).all === true);
  await shot(pg, '18_admin_people_lv');
  await pg.close();
  pg = await open('me');
  home = await pg.textContent('#app');
  c('テスター：タイトルに関係なくすべて聞ける', (await pg.$$('.tag.lock')).length === 0 && /テスター：すべての回を聞けます/.test(home));
  await pg.close();

  // 前の形（音声の場所が podEps.path）は、運ぶ人が開くと podSrc に移る
  await env.withSecurityRulesDisabled(async (cx) => {
    await setDoc(doc(cx.firestore(), 'podEps/eold'), { sid: sidT, no: 9, title: '前の形の回', prev: '', path: 'pod/old-xxxx.mp3', dur: 20, pub: true, qs: [], qn: 0 });
  });
  pg = await open('mgr');
  const eo = await adminGet(env, 'podEps/eold'), so = await adminGet(env, 'podSrc/eold');
  c('前の形の回：運ぶ人が開くと、音声の場所が podSrc に移る（回からは消える）', eo && !eo.path && eo.au === true && so && so.path === 'pod/old-xxxx.mp3' && so.lv === 0);
  await pg.close();

  // CORS がまだの時（本番で setup_pod_cors.sh の前）：取りに行けなくても、前の形（ダウンロード URL）で聞ける
  pg = await open('me');
  await pg.route(/alt=media/, (rt) => (/^Firebase /.test(rt.request().headers().authorization || '') ? rt.abort() : rt.continue()));
  await pg.click('.sr:has-text("ナギ編")'); await pg.waitForSelector('.sh');
  await pg.click('.ep >> nth=0');
  await pg.click('[data-act=play]');
  await pg.waitForFunction(() => { const a = document.getElementById('au'); return a.src && a.currentTime > 0.5; }, null, { timeout: 15000 }).catch(() => {});
  c('CORS がまだの時は、前の形（ダウンロード URL）で再生できる', await pg.evaluate(() => { const a = document.getElementById('au'); return /token=/.test(a.src) && a.currentTime > 0.5; }));
  await pg.close();

  // 形1のファイル名（番号_シリーズ_タイトル。番号は全体の通し番号）
  pg = await open('mgr');
  await pg.click('[data-act=go][data-h="#/admin"]');
  await pg.setInputFiles('#aufiles', [mp3(3, '05_BR_組織とは.mp3'), mp3(3, '02_初心者_ABCはお見合いです2_当日編.mp3'), mp3(3, '04_BR_SFの重要性_商売人の自覚.mp3'), mp3(3, '21_ルビー_遅咲き早咲き.mp3'), mp3(3, '01_初心者_ABCはお見合いです1_前日編.mp3')]);
  await pg.waitForSelector('[data-up=ser]');
  const upv = await pg.evaluate(() => [...document.querySelectorAll('.uprow')].map((d) => [d.querySelector('[data-up=ser]').value, d.querySelector('[data-up=no]').value, d.querySelector('[data-up=title]').value].join('|')));
  c('形1：番号_シリーズ_タイトル を読み、シリーズの中で通し番号の順に第1回から数える', JSON.stringify(upv) === JSON.stringify(['BR|2|組織とは', '初心者|2|ABCはお見合いです2 当日編', 'BR|1|SFの重要性 商売人の自覚', 'ルビー|1|遅咲き早咲き', '初心者|1|ABCはお見合いです1 前日編']));
  c('形1：新しいシリーズの段階の見当が出る（BR 以上・ルビー 以上）', /「BR」を作ります（聞ける人：BR 以上/.test(await pg.textContent('#adm')) && /「ルビー」を作ります（聞ける人：ルビー 以上/.test(await pg.textContent('#adm')));
  await shot(pg, '19_admin_up_form1');
  await pg.click('[data-act=upgo]');
  await pg.waitForFunction(() => /5本 入れました/.test(document.getElementById('toast').textContent), null, { timeout: 60000 });
  const SS = await adminList(env, 'podSeries'), EE = await eps();
  const lvOfS = (t) => (SS.find((x) => x.title === t) || {}).lv;
  c('形1：新しいシリーズは BR→BR 以上・ルビー→ルビー 以上・初心者→だれでも で作る', lvOfS('BR') === 1 && lvOfS('ルビー') === 2 && (lvOfS('初心者') || 0) === 0);
  const brE = EE.filter((e) => e.sid === (SS.find((x) => x.title === 'BR') || {}).id).sort((a, b) => a.no - b.no).map((e) => e.no + e.title);
  c('形1：BR の回が通し番号の順に並ぶ（第1回 SF・第2回 組織とは）', JSON.stringify(brE) === JSON.stringify(['1SFの重要性 商売人の自覚', '2組織とは']));
  // 同じファイル名をもう一度 → 差し替え（新しい回は増えない）
  await pg.setInputFiles('#aufiles', [mp3(1, '04_BR_SFの重要性_商売人の自覚.mp3')]);
  await pg.waitForSelector('[data-up=ser]');
  c('形1：同じタイトルは「差し替え」', /差し替え/.test(await pg.textContent('.uprow')));
  await pg.click('[data-act=upgo]');
  await pg.waitForFunction(() => /1本 入れました/.test(document.getElementById('toast').textContent), null, { timeout: 30000 });
  c('形1：差し替えても回は増えない', (await eps()).length === EE.length);
  // 形3：番号の無いファイル名（シリーズ_タイトル）。同じタイトルは差し替え、無ければシリーズの最後に足す
  await pg.setInputFiles('#aufiles', [mp3(1, 'BR_SFの重要性_商売人の自覚.mp3'), mp3(2, 'BR_ばんごうのない回.mp3'), mp3(3, 'ばんごうもシリーズもない.mp3')]);
  await pg.waitForSelector('[data-up=ser]');
  const f3 = await pg.$$eval('.uprow', (L) => L.map((x) => x.textContent));
  const v3 = await pg.$$eval('[data-up]', (L) => L.map((x) => x.value));
  const brNo = EE.find((e) => e.title === 'SFの重要性 商売人の自覚').no, brTop = Math.max(...EE.filter((e) => e.sid === EE.find((x) => x.title === 'SFの重要性 商売人の自覚').sid).map((e) => e.no));
  c('形3：番号の無いファイル名でも、同じタイトルの回は「差し替え」（その回の番号）', /差し替え/.test(f3[0]) && v3[0] === 'BR' && Number(v3[1]) === brNo);
  c('形3：同じタイトルが無ければ「新しい回」で、シリーズの最後の番号', /新しい回/.test(f3[1]) && /シリーズの最後（第/.test(f3[1]) && Number(v3[4]) === brTop + 1);
  c('シリーズも番号も無いファイルは「シリーズ・回・タイトルを入れてください」', /シリーズ・回・タイトルを入れてください/.test(f3[2]));
  await pg.fill('[data-up=ser][data-i="2"]', 'BR');
  await pg.locator('[data-up=ser][data-i="2"]').blur();
  await pg.waitForFunction(() => !/シリーズ・回・タイトルを入れてください/.test(document.querySelectorAll('.uprow')[2].textContent), null, { timeout: 3000 }).catch(() => {});
  const n3 = await pg.$$eval('[data-up=no]', (L) => L.map((x) => Number(x.value)));
  c('シリーズを入れると、番号が自動で付く（最後に足す・同じ時に足す回と重ならない）', await pg.evaluate(() => !/入れてください/.test(document.querySelectorAll('.uprow')[2].textContent)) && n3[2] === brTop + 2);
  await shot(pg, '19b_admin_nonum');
  await pg.click('[data-act=upclear]');
  await pg.close();

  // 開いた時の先読み：続きの回を1本だけ裏で読み込み、再生を押した時はもう取りに行かない
  pg = await open('me');
  await sleep(4000);
  const wt = await pg.evaluate(() => { const e = warmTarget(); return e && { id: e.id, locked: isLocked(e), heard: isHeard(e.id) }; });
  c('開いた時の先読み：音声を1本だけ取りに行く（2秒待ってから）', pg._aud.length === 1 && !!wt && !wt.locked);
  await pg.evaluate((id) => playEp(id), wt.id);
  await pg.waitForFunction(() => { const a = document.getElementById('au'); return a.src && a.currentTime > 0.3; }, null, { timeout: 15000 }).catch(() => {});
  c('開いた時の先読み：その回の再生を押しても、もう取りに行かない（すぐ始まる）', pg._aud.length <= 2 && await pg.evaluate(() => /^blob:/.test(document.getElementById('au').src) && document.getElementById('au').currentTime > 0.3) && pg._aud.filter((u) => u === pg._aud[0]).length === 1);
  await pg.close();
  // データ節約がオンの端末では読み込まない
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => { Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: true }) }); });
    const p2 = await ctx.newPage();
    await p2.route(/www\.gstatic\.com\/firebasejs\/[^/]+\/(.+\.js)$/, (rt) => { const f = path.join(path.dirname(require.resolve('firebase/package.json')), rt.request().url().split('/').pop()); rt.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) }); });
    let n = 0; p2.on('request', (rq) => { if (/alt=media/.test(rq.url())) n++; });
    await p2.goto('http://127.0.0.1:8766/pod/?emu=1');
    await p2.waitForSelector('#li-mail');
    await p2.fill('#li-mail', 'me@example.test'); await p2.fill('#li-pass', 'test-pass-1');
    await p2.click('[data-act=login]');
    await p2.waitForFunction(() => !document.getElementById('li-mail') && !/読み込み中/.test(document.getElementById('app').textContent), null, { timeout: 15000 });
    await sleep(4000);
    c('データ節約がオンの端末では、開いた時の先読みをしない', n === 0);
    await ctx.close();
  }

  await browser.close(); srv.close(); await env.cleanup();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

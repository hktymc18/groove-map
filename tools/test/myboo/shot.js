// 💬 マイブー（myboo/）の画面写真。Firebase はにせもの（架空データ・本番につながない）。出力は tools/test/out/boo_*.png
//   使い方：node tools/test/myboo/shot.js   （リポジトリの一番上で。Playwright と Chromium が要る）
//   ついでに「送る→返事が足される」「振り返り」「消す」も動かして確かめる（FAIL があれば最後に NG）
'use strict';
const path = require('path'), fs = require('fs'), http = require('http');
let chromium;
try { chromium = require('playwright').chromium; } catch (e) { chromium = require('/opt/node22/lib/node_modules/playwright').chromium; }
const ROOT = path.join(__dirname, '../../..'), OUT = path.join(__dirname, '../out');
fs.mkdirSync(OUT, { recursive: true });
const STUB = fs.readFileSync(path.join(__dirname, 'fake_firebase.js'), 'utf8');
const srv = http.createServer((q, r) => {
  const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(ROOT) || !fs.existsSync(p)) { r.writeHead(404); r.end(); return; }
  r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' }); r.end(fs.readFileSync(p));
});
let fails = 0;
const c = (n, ok) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n); if (!ok) fails++; };
(async () => {
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + srv.address().port + '/myboo/';
  const br = await chromium.launch();
  const page = async (fake) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => console.log('pageerror: ' + e.message));
    // 後に足した route が先に効く：まず全部を空に、そのあと app だけにせものを返す
    await pg.route(/gstatic\.com\/firebasejs\//, (rt) => rt.fulfill({ contentType: 'text/javascript', body: '' }));
    await pg.route(/gstatic\.com\/firebasejs\/.*app-compat\.js/, (rt) => rt.fulfill({ contentType: 'text/javascript', body: STUB }));
    await pg.route(/fonts\.(googleapis|gstatic)\.com/, (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    await pg.addInitScript((f) => { window.__FAKE = f; window.confirm = () => true; }, fake);
    return pg;
  };
  const shot = async (pg, name, full) => { await pg.waitForTimeout(150); await pg.screenshot({ path: path.join(OUT, 'boo_' + name + '.png'), fullPage: !!full }); };
  const D = {
    uid: 'me', user: { name: '見本 さくら', status: 'active' }, access: { mgr: true },
    chars: {
      c1: { name: 'はじめてのお客さん', role: 'partner', intro: '興味はあるけれど、少し疑っている人。説明の練習に。', prompt: '架空の会社員。', rubric: '共感・質問', order: 1, pub: true },
      c2: { name: '話し方コーチ', role: 'coach', intro: 'スピーチの原稿や話し方を見て、伝わり方を一緒に直します。', prompt: '架空のコーチ。', order: 2, pub: true },
      c3: { name: '案内係', role: 'guide', intro: '使い方や、練習の進め方を案内します。', prompt: '架空の案内係。', order: 3, pub: false }
    },
    threads: { me_c1: { uid: 'me', cid: 'c1', n: 3, msgs: [
      { r: 'u', t: 'こんにちは。今日は15分だけお時間ください。' }, { r: 'a', t: 'こんにちは。友だちに言われて来たんですけど、正直あまり時間がなくて。' },
      { r: 'u', t: '来てくださってありがとうございます。最近、お手入れで気になっていることはありますか？' }, { r: 'a', t: '乾燥ですかね。でも、いろいろ試してもあまり変わらなくて。' }] } },
    memo: { text: '・呼び名：さくら\n・目標：1月の発表で、3分落ち着いて話す\n・苦手：最初のあいさつが早口になる\n・続き：相手の言葉をくり返してから質問する' }
  };
  // ホーム
  let pg = await page(D);
  await pg.goto(base); await pg.waitForSelector('.ttl');
  c('ホームにキャラが並ぶ（運ぶ人には準備中も）', (await pg.locator('.ch').count()) === 3);
  c('続きから話せる印', (await pg.textContent('main')).includes('続きから話せます'));
  await shot(pg, 'home');
  // 会話：送ると返事が足される
  await pg.goto(base + '#/talk/c1'); await pg.waitForSelector('#say');
  c('会話の記録が出る', (await pg.locator('.b').count()) === 4);
  c('2回話していれば振り返りを押せる', !(await pg.isDisabled('#rvBtn')));
  await pg.fill('#say', 'わかります。私も同じでした。');
  await pg.click('#sendBtn'); await pg.waitForFunction(() => document.querySelectorAll('.b').length === 6);
  c('送ると本人と返事が足される', (await pg.locator('.b.a').last().textContent()).includes('具体的に'));
  c('残りの回数が出る', (await pg.textContent('#left')).includes('あと 57 回'));
  c('関数には op・cid・text が渡る', await pg.evaluate(() => JSON.stringify(window.__CALLS[0]) === JSON.stringify({ op: 'talk', cid: 'c1', text: 'わかります。私も同じでした。' })));
  await shot(pg, 'talk');
  // 振り返り
  await pg.click('#rvBtn'); await pg.waitForSelector('.sec');
  c('振り返りの3つの欄', (await pg.locator('.sec').count()) === 3);
  await shot(pg, 'review', true);
  // 覚えていること・消す
  await pg.goto(base + '#/memo'); await pg.waitForSelector('.memo');
  c('覚え書きが出る', (await pg.textContent('.memo')).includes('早口'));
  await shot(pg, 'memo');
  await pg.click('[data-act=delAll]'); await pg.waitForFunction(() => !document.querySelector('.memo'));
  c('すべて消すと、覚え書きと会話の記録を消す', await pg.evaluate(() => window.__DELETED.indexOf('booMemo/me') >= 0 && window.__DELETED.indexOf('booThreads/me_c1') >= 0));
  // 管理
  await pg.goto(base + '#/admin/c1'); await pg.waitForSelector('#a-name');
  await shot(pg, 'admin', true);
  await pg.fill('#a-name', '架空のお客さん（直した）'); await pg.click('[data-act=saveChar]'); await pg.waitForSelector('.li');
  c('保存すると決まった項目だけ書く', await pg.evaluate(() => { const w = window.__WRITES['booChars/c1']; return w && w.name === '架空のお客さん（直した）' && Object.keys(w).every((k) => ['name', 'role', 'intro', 'prompt', 'rubric', 'order', 'pub', 'by', 'at'].indexOf(k) >= 0); }));
  // 会員（運ぶ人でない）：準備中は見えない・管理の入口なし
  pg = await page(Object.assign({}, D, { access: { mgr: false } }));
  await pg.goto(base); await pg.waitForSelector('.ttl');
  c('会員には準備中のキャラを出さない（読むのも pub だけ）', (await pg.locator('.ch').count()) === 2 && await pg.evaluate(() => window.__QUERIES.some((q) => q === 'booChars?pub==true')));
  c('会員には「キャラを作る」を出さない', (await pg.locator('a[href="#/admin"]').count()) === 0);
  c('NAVIGATOR に戻るボタンは無い（別のアプリ）', (await pg.locator('a[href="../"]').count()) === 0);
  c('PC ではホーム画面に置く案内を出さない', (await pg.locator('#a2hs').count()) === 0);
  // iPhone の Safari：ホーム画面に置く案内
  {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
    const ip = await ctx.newPage();
    await ip.route(/gstatic\.com\/firebasejs\//, (rt) => rt.fulfill({ contentType: 'text/javascript', body: '' }));
    await ip.route(/gstatic\.com\/firebasejs\/.*app-compat\.js/, (rt) => rt.fulfill({ contentType: 'text/javascript', body: STUB }));
    await ip.route(/fonts\.(googleapis|gstatic)\.com/, (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    await ip.addInitScript((f) => { window.__FAKE = f; }, Object.assign({}, D, { access: { mgr: false } }));
    await ip.goto(base); await ip.waitForSelector('.ttl');
    c('iPhone の Safari ではホーム画面に置く案内を出す', (await ip.locator('#a2hs').count()) === 1);
    await shot(ip, 'iphone');
    await ip.click('[data-act=a2hsOff]'); await ip.reload(); await ip.waitForSelector('.ttl');
    c('閉じたら次から出さない', (await ip.locator('#a2hs').count()) === 0);
    await ctx.close();
  }
  // 使える人でない
  pg = await page(Object.assign({}, D, { access: null }));
  await pg.goto(base); await pg.waitForSelector('.card');
  c('使える人でなければ試験中の案内', (await pg.textContent('main')).includes('試験中'));
  await shot(pg, 'gate');
  // ログインしていない
  pg = await page(Object.assign({}, D, { uid: null }));
  await pg.goto(base); await pg.waitForSelector('#li-mail');
  await shot(pg, 'login');
  // 関数のエラーはそのまま見せる
  pg = await page(Object.assign({}, D, { talkError: '今日はここまでです（1日60回まで）。また明日話しましょう' }));
  await pg.goto(base + '#/talk/c1'); await pg.waitForSelector('#say');
  await pg.fill('#say', 'まだ話したい'); await pg.click('#sendBtn'); await pg.waitForFunction(() => document.getElementById('talkErr').textContent);
  c('上限などのエラーを画面に出し、言葉を入力欄に戻す', (await pg.textContent('#talkErr')).includes('1日60回') && (await pg.inputValue('#say')) === 'まだ話したい');
  await br.close(); srv.close();
  console.log(fails ? 'NG ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + (e && e.stack)); process.exit(1); });

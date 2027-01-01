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
  const br = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const page = async (fake) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const pg = await ctx.newPage();
    pg.on('pageerror', (e) => console.log('pageerror: ' + e.message));
    // 後に足した route が先に効く：まず全部を空に、そのあと app だけにせものを返す
    await pg.route(/gstatic\.com\/firebasejs\//, (rt) => rt.fulfill({ contentType: 'text/javascript', body: '' }));
    await pg.route(/gstatic\.com\/firebasejs\/.*app-compat\.js/, (rt) => rt.fulfill({ contentType: 'text/javascript', body: STUB }));
    await pg.route(/fonts\.(googleapis|gstatic)\.com/, (rt) => rt.fulfill({ contentType: 'text/css', body: '' }));
    await pg.addInitScript((f) => { window.__CTX = 0; const A = window.AudioContext; window.AudioContext = class extends A { constructor() { super(); window.__CTX++; } }; window.__FAKE = f; window.confirm = () => true; }, fake);
    return pg;
  };
  const shot = async (pg, name, full) => { await pg.waitForTimeout(150); await pg.screenshot({ path: path.join(OUT, 'boo_' + name + '.png'), fullPage: !!full }); };
  const D = {
    uid: 'me', user: { name: '見本 さくら', status: 'active' }, access: { mgr: true },
    chars: {
      c1: { name: 'はじめてのお客さん', role: 'partner', intro: '興味はあるけれど、少し疑っている人。説明の練習に。', prompt: '架空の会社員。', rubric: '共感・質問', order: 1, pub: true },
      c2: { name: '話し方コーチ', role: 'coach', intro: 'スピーチの原稿や話し方を見て、伝わり方を一緒に直します。', prompt: '架空のコーチ。【セリフ】\n相方：架空のカンペ1\n1 架空のセリフ1です。\n相方：架空のカンペ2\n2 架空のセリフ2です。\n3 架空のセリフ3です。\n相方：架空のしめ', order: 2, pub: true },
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
  await pg.click('#sendBtn'); await pg.waitForFunction(() => /あと/.test(document.getElementById('left').textContent) && document.querySelectorAll('.b').length === 6);
  c('送ると本人と返事が足される', (await pg.locator('.b.a').last().textContent()).includes('具体的に'));
  c('残りの回数が出る', (await pg.textContent('#left')).includes('あと 57 回'));
  c('アメリカの関数に、合言葉・キャラ・言葉が本文で渡る（前もっての確かめが要らない形）', await pg.evaluate(() => { const x = window.__CALLS.find((y) => y.op === 'turn'); return x.url === 'https://us-central1-hotlist-21865.cloudfunctions.net/booTurn' && x.ct === 'text/plain' && x.token === 'tok' && x.cid === 'c1' && x.text === 'わかります。私も同じでした。' && x.voice === false; }));
  c('会話を開いた時に、関数を起こす', await pg.evaluate(() => window.__CALLS[0].op === 'warm' && window.__CALLS[0].nods === false));
  await shot(pg, 'talk');
  c('声がオフなら、文字で送っても声を鳴らさない', await pg.evaluate(() => !window.BooVoice.isPlaying()) && (await pg.locator('.again').count()) === 0);
  // 声：にせのマイクで本当に録音する
  c('入力欄が空ならマイク、文字があれば送るボタン', await pg.isVisible('#micBtn') && !(await pg.isVisible('#sendBtn')));
  await pg.evaluate(() => { // 0.3秒の音（WAV）を返事の声の代わりに
    const n = 4800, b = new DataView(new ArrayBuffer(44 + n * 2)); const w = (o, s) => [].forEach.call(s, (x, i) => b.setUint8(o + i, x.charCodeAt(0)));
    w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
    window.__TONE = btoa(String.fromCharCode.apply(null, new Uint8Array(b.buffer)));
  });
  await pg.click('#micBtn'); await pg.waitForFunction(() => /0:01/.test(document.getElementById('recTxt').textContent));
  await shot(pg, 'rec');
  await pg.click('[data-act=recCancel]');
  c('やめると何も送らず、入力欄に戻る', await pg.isVisible('#micBtn') && await pg.evaluate(() => !window.__CALLS.some((x) => x.audio)));
  c('声で話し始めた時に、相づちの声を端末に覚える', await pg.evaluate(() => JSON.parse(localStorage.getItem('boo_nods_partner')).length === 3));
  await pg.click('#micBtn'); await pg.waitForFunction(() => /0:01/.test(document.getElementById('recTxt').textContent));
  await pg.click('#recSend'); await pg.waitForSelector('.again');
  const h = await pg.evaluate(() => window.__CALLS.find((x) => x.audio).audio);
  const wb = Buffer.from(h, 'base64');
  c('録音は WAV・16kHz・1ch・16bit で届く', wb.toString('latin1', 0, 4) === 'RIFF' && wb.readUInt32LE(24) === 16000 && wb.readUInt16LE(22) === 1 && wb.readUInt16LE(34) === 16 && wb.readUInt32LE(40) === wb.length - 44);
  c('録音に音が入っている（1秒以上・無音でない）', wb.length > 32000 && wb.subarray(44).some((x) => x > 20 && x < 235));
  c('サーバーの確かめ（wavSec）を通る', require('../../../functions/boo-voice.js').wavSec(h) > 0.9);
  c('聞き取った言葉が吹き出しに出て、返事が声になる', (await pg.locator('.b.u').last().textContent()) === '声で話した言葉です' && await pg.evaluate(() => window.__CALLS.filter((x) => x.op === 'turn').length === 2 && !window.__CALLS.some((x) => x.op === 'hear' || x.op === 'talk' || x.op === 'speak')));
  c('先に流した相づちの番号を伝える', await pg.evaluate(() => { const x = window.__CALLS.filter((y) => y.op === 'turn').pop(); return x.voice === true && x.nod >= 0 && x.nod < 3; }));
  await pg.waitForFunction(() => /聞き取り/.test([].slice.call(document.querySelectorAll('.spd')).pop().textContent));
  c('運ぶ人には、声が出るまでの秒数が出る', /^声まで [\d.]+秒（読む 0\.2秒 ・ 聞き取り 0\.7秒 ・ 考える 0\.9秒 ・ 声 0\.5秒）アメリカ ・ いつもの$/.test(await pg.locator('.spd').last().textContent()));
  c('流れている間は「止める」', (await pg.textContent('.again')).includes('止める'));
  await pg.waitForFunction(() => /もう一度聞く/.test(document.querySelector('.again').textContent));
  c('鳴り終わると「もう一度聞く」', true);
  await pg.click('.again'); await pg.waitForFunction(() => window.BooVoice.isPlaying());
  await pg.click('.again');
  c('もう一度聞く・止める（関数は呼び直さない）', await pg.evaluate(() => !window.BooVoice.isPlaying() && window.__CALLS.filter((x) => x.op === 'turn').length === 2));
  await shot(pg, 'voice');
  await pg.click('#micBtn'); await pg.waitForFunction(() => /0:0/.test(document.getElementById('recTxt').textContent));
  await pg.goto(base + '#/memo'); await pg.waitForSelector('.memo'); await pg.waitForTimeout(300);
  c('録音中に画面を離れたら送らない', await pg.evaluate(() => window.__CALLS.filter((x) => x.audio).length === 1));
  // 声の列：届いた順がばらばらでも番号の順・相づちが先・欠けは飛ばす
  c('声の列は、相づち→番号の順に流れ、欠けた分は飛ばす', await pg.evaluate(async () => {
    BooVoice.unlock(); const at = [], S = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (t) { at.push(t); return S.apply(this, arguments); };
    let first = 0; const t0 = performance.now();
    await new Promise((ok) => { const q = BooVoice.queue({ start: () => { first = at.length; }, end: ok, fail: () => at.push('fail') }); q.add(2, window.__TONE); q.lead(window.__TONE); q.add(1, null); setTimeout(() => { q.add(0, window.__TONE); q.finish(3); }, 60); });
    AudioBufferSourceNode.prototype.start = S;
    return at.length === 3 && first === 2 && at[1] >= at[0] + 0.29 && at[2] >= at[1] + 0.29 && performance.now() - t0 > 800 && !BooVoice.isPlaying();
  }));
  // うまくいかない時
  const say = async (mode, t) => { await pg.evaluate((m) => { window.__TURN = m; }, mode); await pg.goto(base + '#/'); await pg.goto(base + '#/talk/c1'); await pg.waitForSelector('#say'); await pg.fill('#say', t); await pg.click('#sendBtn'); };
  await say('err', '上限の時'); await pg.waitForFunction(() => /ここまで/.test(document.getElementById('talkErr').textContent));
  c('断られたら理由を出し、書いた言葉を戻す', (await pg.inputValue('#say')) === '上限の時' && !(await pg.isDisabled('#sendBtn')) && await pg.evaluate(() => !BooVoice.isPlaying()));
  await say('cut', '途中で切れる'); await pg.waitForFunction(() => /途中で切れました/.test(document.getElementById('talkErr').textContent));
  c('途中で切れたら知らせ、次を送れる', (await pg.locator('.dots').count()) === 0 && await pg.evaluate(() => !document.getElementById('micBtn').disabled));
  await say('away', '前の呼び方'); await pg.waitForSelector('.again');
  c('関数がまだ無い時は、前の呼び方で返事と声が出る', await pg.evaluate(() => window.__CALLS.slice(-2).map((x) => x.op).join() === 'talk,speak') && (await pg.textContent('.spd')).includes('前の呼び方'));
  await pg.evaluate(() => { window.__TURN = ''; });
  await pg.goto(base + '#/'); await pg.waitForSelector('[data-act=region]'); await pg.click('[data-act=region]'); await pg.click('[data-act=nod]');
  await pg.click('[data-act=brain]'); c('運ぶ人は頭を切り替えられる', (await pg.textContent('[data-act=brain]')).includes('速いモード'));
  c('運ぶ人は場所を東京に、だれでも相づちをオフにできる', (await pg.textContent('[data-act=region]')).includes('東京') && (await pg.textContent('[data-act=nod]')).includes('オフ'));
  await shot(pg, 'home_set', true);
  await pg.goto(base + '#/talk/c1'); await pg.waitForSelector('#say'); await pg.fill('#say', '東京で'); await pg.click('#sendBtn'); await pg.waitForSelector('.spd');
  c('東京の関数を呼ぶ', await pg.evaluate(() => /^https:\/\/asia-northeast1-/.test(window.__CALLS.filter((x) => x.op === 'turn').pop().url)) && (await pg.textContent('.spd')).includes('東京 ・ 速いモード') && await pg.evaluate(() => window.__CALLS.filter((x) => x.op === 'turn').pop().brain === 'fast'));
  // 台本モード
  await pg.goto(base + '#/talk/c1'); await pg.waitForSelector('#micBtn');
  c('【セリフ】の無いキャラには台本のボタンを出さない', (await pg.locator('a[href^="#/stage/"]').count()) === 0);
  await pg.goto(base + '#/talk/c2'); await pg.click('a[href="#/stage/c2"]'); await pg.waitForSelector('#sgGo:not([disabled])');
  c('次のセリフが見える', (await pg.textContent('#sgTx')) === '架空のセリフ1です。' && (await pg.textContent('#sgNo')) === '次 1 / 3');
  await shot(pg, 'stage');
  const nCall = await pg.evaluate(() => window.__CALLS.length);
  c('押した瞬間に流れる（待たない）', await pg.evaluate(() => { document.getElementById('sgGo').click(); return window.BooVoice.isPlaying(); }));
  await pg.evaluate(() => document.getElementById('sgGo').click());
  c('話している間の2度押しで進まない', (await pg.textContent('#sgNo')) === 'いま 1 / 3');
  await pg.waitForFunction(() => document.getElementById('sgNo').textContent === '次 2 / 3');
  await pg.keyboard.press('PageDown'); await pg.waitForFunction(() => document.getElementById('sgNo').textContent === '次 3 / 3');
  c('リモコン（PageDown）でも送れる', true);
  await pg.click('[data-act=sgBack]'); c('1つ戻る', (await pg.textContent('#sgNo')) === '次 2 / 3');
  await pg.click('#sgGo'); await pg.waitForFunction(() => document.getElementById('sgNo').textContent === '次 3 / 3');
  await pg.click('#sgGo'); await pg.waitForFunction(() => document.getElementById('sgNo').textContent === 'おしまい');
  c('最後まで行くと、押せなくなる', await pg.isDisabled('#sgGo'));
  await pg.click('[data-act=sgTop]'); c('最初から', (await pg.textContent('#sgNo')) === '次 1 / 3');
  c('流している間は通信しない', (await pg.evaluate(() => window.__CALLS.length)) === nCall);
  await pg.goto(base + '#/talk/c1'); await pg.goto(base + '#/stage/c2'); await pg.waitForSelector('#sgGo:not([disabled])');
  c('2回目からは、覚えてある声を使う', (await pg.evaluate(() => window.__CALLS.filter((x) => x.op === 'script').length)) === 1);
  c('自分のカンペが見える', (await pg.textContent('#sgMe')) === '架空のカンペ1');
  await pg.click('[data-act=sgSkip]');
  c('読まずに次へ：声を出さずに進む', (await pg.textContent('#sgNo')) === '次 2 / 3' && (await pg.textContent('#sgMe')) === '架空のカンペ2' && !(await pg.evaluate(() => window.BooVoice.isPlaying())));
  c('話している間に押すと、声を止めて次へ（飛ばしすぎない）', await pg.evaluate(() => { document.getElementById('sgGo').click(); const on = window.BooVoice.isPlaying(); document.querySelector('[data-act=sgSkip]').click(); return on && !window.BooVoice.isPlaying() && document.getElementById('sgNo').textContent === '次 3 / 3'; }));
  await pg.click('[data-act=sgSkip]'); await pg.click('[data-act=sgSkip]');
  c('最後まで飛ばすと、しめのカンペ', (await pg.textContent('#sgNo')) === 'おしまい' && (await pg.textContent('#sgMe')) === '架空のしめ');
  await pg.keyboard.press('PageUp'); c('リモコン（PageUp）で戻る', (await pg.textContent('#sgNo')) === '次 3 / 3');
  // 音が出ない時（iPhone で、出口が止まったまま「動いている」と言う時のまね）
  await pg.click('[data-act=sgTop]');
  await pg.evaluate(() => { window.__P = HTMLMediaElement.prototype.play; window.__N = 0; HTMLMediaElement.prototype.play = function () { window.__N++; return Promise.resolve(); }; });
  await pg.click('#sgGo'); await pg.waitForFunction(() => document.getElementById('sgNo').textContent === '次 2 / 3', null, { timeout: 8000 });
  c('鳴り始めない時は、別の流し方で自動で流し直す', await pg.evaluate(() => window.__N === 1 && document.getElementById('sgErr').textContent === ''));
  await pg.evaluate(() => { window.__S = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function () { throw new Error('test'); }; });
  await pg.click('#sgGo'); await pg.waitForFunction(() => /音が出ませんでした/.test(document.getElementById('sgErr').textContent), null, { timeout: 8000 });
  c('どうしても鳴らない時は、知らせて、セリフを進めない', (await pg.textContent('#sgNo')) === '次 2 / 3' && !(await pg.isDisabled('#sgGo')));
  await pg.evaluate(() => { HTMLMediaElement.prototype.play = window.__P; AudioBufferSourceNode.prototype.start = window.__S; });
  await pg.click('#sgGo'); await pg.waitForFunction(() => document.getElementById('sgNo').textContent === '次 3 / 3', null, { timeout: 8000 });
  c('もう一度押すと、同じセリフから流れる', (await pg.textContent('#sgErr')) === '');
  c('止まった音の出口は、押した時に作り直す', await pg.evaluate(async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const a = window.BooVoice.unlock(); await wait(1200); const same = window.BooVoice.unlock() === a;
    await a.suspend(); const b = window.BooVoice.unlock(); await wait(300);
    return same && b !== a && a.state === 'closed' && b.state === 'running';
  }));
  const pre = await page(await pg.evaluate(() => window.__FAKE)); await pre.addInitScript((t) => { window.__TONE = t; }, await pg.evaluate(() => window.__TONE)); await pre.goto(base + '#/stage/c2'); await pre.waitForSelector('#sgGo:not([disabled])');
  c('押す前には、音の出口を作らない', (await pre.evaluate(() => window.__CTX)) === 0); await pre.close();
  // 台本を直す
  await pg.click('a[href="#/script/c2"]'); await pg.waitForSelector('#bo3');
  await pg.fill('#me2', '足したカンペ'); await pg.click('[data-act=sdSave]'); await pg.waitForSelector('#sgGo:not([disabled])');
  c('カンペだけ直した時は、声を作り直さない', (await pg.evaluate(() => window.__CALLS.filter((x) => x.op === 'script').length)) === 1);
  await pg.click('a[href="#/script/c2"]'); await pg.waitForSelector('#bo3');
  await pg.click('[data-act=sdAdd][data-i="0"]'); await pg.fill('#me1', '間のカンペ'); await pg.fill('#bo1', '間のセリフです。');
  await pg.click('[data-act=sdDown][data-i="1"]'); await shot(pg, 'script', true);
  await pg.evaluate(() => { window.__SAID = []; window.confirm = (m) => { window.__SAID.push(m); return false; }; });
  await pg.click('header a.ib'); c('保存していない時は、離れる前に聞く', await pg.evaluate(() => { const ok = window.__SAID.length === 1 && location.hash === '#/script/c2'; window.confirm = () => true; return ok; }));
  await pg.click('[data-act=sdSave]'); await pg.waitForSelector('#sgGo:not([disabled])');
  const w2 = await pg.evaluate(() => window.__WRITES['booChars/c2']);
  c('足して並べ替えて保存できる（ほかの項目は残る）', w2.prompt === '架空のコーチ。\n\n【セリフ】\n相方：架空のカンペ1\n1 架空のセリフ1です。\n相方：架空のカンペ2\n2 架空のセリフ2です。\n相方：間のカンペ\n3 間のセリフです。\n相方：足したカンペ\n4 架空のセリフ3です。\n相方：架空のしめ' && w2.role === 'coach' && w2.order === 2 && w2.pub === true && !!w2.intro, w2);
  c('セリフが変わったら、声を作り直す', (await pg.textContent('#sgNo')) === '次 1 / 4' && (await pg.evaluate(() => window.__CALLS.filter((x) => x.op === 'script').length)) === 2);
  // 新しい台本を、貼り付けて作る
  await pg.goto(base + '#/admin'); await pg.click('a[href="#/script/new"]'); await pg.fill('#s-name', '架空の台本');
  await pg.click('summary'); await pg.fill('#s-paste', '架空：どうもー！\nブー：マイブーです。\n架空：もうええわ'); await pg.click('[data-act=sdPaste]');
  await pg.click('[data-act=sdSave]'); await pg.waitForSelector('#sgGo:not([disabled])');
  c('貼り付けて、新しい台本を作れる', (await pg.textContent('#sgNo')) === '次 1 / 1' && (await pg.textContent('#sgMe')) === 'どうもー！' && await pg.evaluate(() => { const k = Object.keys(window.__WRITES).find((x) => /new/.test(x)); return window.__WRITES[k].pub === false && window.__WRITES[k].role === 'partner'; }));
  await pg.goto(base + '#/talk/c1'); await pg.waitForSelector('#micBtn');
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
  await pg.selectOption('#a-voice', 'google:Kore'); await pg.click('[data-act=sample]'); await pg.waitForFunction(() => window.__CALLS.some((x) => x.op === 'sample'));
  c('試し聞きは選んだ声で', await pg.evaluate(() => window.__CALLS.find((x) => x.op === 'sample').voice === 'google:Kore'));
  await pg.fill('#a-name', '架空のお客さん（直した）'); await pg.click('[data-act=saveChar]'); await pg.waitForSelector('.li');
  c('保存すると決まった項目だけ書く', await pg.evaluate(() => { const w = window.__WRITES['booChars/c1']; return w && w.name === '架空のお客さん（直した）' && Object.keys(w).every((k) => ['name', 'role', 'intro', 'prompt', 'rubric', 'voice', 'order', 'pub', 'by', 'at'].indexOf(k) >= 0) && w.voice === 'google:Kore'; }));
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

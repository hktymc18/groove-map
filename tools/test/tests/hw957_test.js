// v957：COM の日程表をユニオン全員のカレンダーにまとめて入れる（v874 の作り直し）。中身と名前はすべて架空・本物のサイトには行かない
//   パソコン＝ページを全部選んでコピー → 貼り付け／スマホ＝Claude が置いた下書き → どちらも同じ確かめの画面。新しい・変わった・無くなった
const PW = '/opt/node22/lib/node_modules/playwright';
const { chromium } = require(require('fs').existsSync(PW) ? PW : 'playwright');
const fs = require('fs'), path = require('path');
const DIR = path.resolve(__dirname, '../../..'), ST = DIR + '/tools/test/shot', OUT = DIR + '/tools/test/out';
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const SCHED = 'https://www.improveonline.jp/mypage/union/schedule_detail.php?date=2027-01&group=99&mc=1';
const row = ([d, c2, t, sp, mc, pl, on]) => `<tr><td>${d}</td><td>${c2 || ''}</td><td>${t || ''}</td><td>${sp || ''}</td><td>${mc || ''}</td><td>${pl || ''}</td><td>${on ? '<a href="#">利用する</a>' : ''}</td></tr>`;
// 本物の日程表と同じ形（中身は架空）：空の日・時間なし・（仮）・3日続く予定・テーマが空の日・2つの内容・点線
const ROWS = [['1.1'], ['1.2'], ['1.3', '見本の部屋', '', '', '', '見本スペース'], ['1.4', '(BR-T)'], ['1.5', '【EARLY LANDING】<br>日程の使い方①<br>日程の使い方②', '20:00-', '架空 花子BD', '見本', '見本スペース', 1], ['1.6'],
  ['1.7', 'P＆P①<br>P＆P②', '20:00-', '架空 太郎氏'], ['1.9', '(STAR FORMATION)<br><br>【TIARA】', '16:00-', '', '', '見本スペース'], ['1.10', '【EARLY LANDING】', '18:30-', '', '', '見本スペース', 1], ['1.11', 'SEED-T', '15:00-', '', '', '見本ホール', 1],
  ['1.21', '見本 TRIP'], ['1.22', '見本 TRIP'], ['1.23', '見本 TRIP'], ['1.25', '【EARLY LANDING】<br>日程の使い方①<br>-----------------<br>フレッシュEXP<br>※要予約', '20:00-', '', '', '見本スペース', 1], ['1.31']];
const page0 = (R) => `<!doctype html><html><head><meta charset="utf-8"><title>日程表</title></head><body><div>メニュー</div><table><tr><td>お知らせ</td></tr></table><h2>2027年1月日程表</h2><table id="sch"><tr><th></th><th>内容</th><th>時間</th><th>SP</th><th>MC/AC</th><th>会場</th><th>オンライン</th></tr>${R.map(row).join('')}</table><div>トップへ戻る</div></body></html>`;
async function navPage(b, o) {
  const ctx = await b.newContext({ serviceWorkers: 'block', viewport: { width: o.w || 390, height: 844 }, deviceScaleFactor: o.dsf || 1, colorScheme: o.dark ? 'dark' : 'light', permissions: ['clipboard-read', 'clipboard-write'] });
  await ctx.addInitScript((tester) => { if (location.host !== 'hktymc18.github.io') return; window.__FBDATA = window.__FBDATA || {};
    if (tester) window.__FBDATA['appConfig/features'] = { flags: { hwimp: { on: false, testers: ['j2DPDAccCygHmR9i5K3bTvHnH0V2'] }, mcp: { on: false, testers: [] } } }; }, o.tester !== false);
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await ctx.route('**/*', async (route) => {
    const u = route.request().url();
    if (u.startsWith('https://www.improveonline.jp/')) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: page0(ROWS) });
    if (/app\.js/.test(u) && u.indexOf('firebase') < 0) return route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(DIR + '/app.js') });
    if (u.startsWith('https://hktymc18.github.io/groove-map/') && !/\.(png|js|webmanifest)/.test(u)) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(DIR + '/index.html') });
    if (u.indexOf('firebase-app-compat.js') >= 0) return route.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(ST + '/fbstub.js', 'utf8') });
    if (u.indexOf('firebasejs') >= 0) return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
    return route.fulfill({ status: 404, body: '' });
  });
  return { ctx, page, errs };
}
async function navGo(page, url) {
  await page.goto(url || 'https://hktymc18.github.io/groove-map/');
  await page.waitForFunction(() => window.state && document.getElementById('loginScreen') && document.getElementById('loginScreen').style.display === 'none' && typeof currentUser !== 'undefined' && currentUser && window._evLoadedUid, null, { timeout: 60000 });
  await page.addStyleTag({ content: '#toast,#rnPopOv{display:none!important}' });
}
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }).catch(() => chromium.launch());
  const A = await navPage(b, { dsf: 2 }), pg = A.page, wt = (n) => pg.waitForTimeout(n || 150), ev = (f, a) => pg.evaluate(f, a);
  await navGo(pg); await ev(() => { window.confirm = (m) => { window.__CF = m; return true; }; var ot = toast; toast = function(m) { window.__TM = m; ot(m); }; });
  await ev(() => { switchView('events'); setEventsMode('calendar'); }); await wt(400);
  // 入口
  await ev(() => cvAdd('cal')); await wt(400);
  c('入口：スマホは「＋ 予定」を押した画面の一番上', await ev(() => { var r = document.getElementById('evHwRow'), t = document.getElementById('evTitle'); return !!r.offsetParent && r.getBoundingClientRect().bottom < t.getBoundingClientRect().top; }));
  await pg.screenshot({ path: OUT + '/hw957_cal.png' });
  c('今ある予定・ToDo の画面には出ない', await ev(() => { closeEventModal(true); openEventModal(null, '', '', 'task'); var a = document.getElementById('evHwRow').offsetParent; closeEventModal(true); return !a; }));
  await ev(() => cvAdd('cal')); await wt(300); await ev(() => document.getElementById('evHwRow').click()); await wt(400);
  const t0 = await ev(() => document.getElementById('hwOv').textContent);
  c('入口の画面：スクショを Claude に・パソコンは貼るだけ・ブックマークは出てこない', /スクショを Claude に送る/.test(t0) && /Ctrl＋A/.test(t0) && !/ブックマーク/.test(t0) && t0.indexOf('スマホ：') < t0.indexOf('パソコン：'));
  await pg.screenshot({ path: OUT + '/hw957_in.png' });
  await ev(() => hwDraftLoad(true)); await wt(); c('届いていない時は、そう伝える', await ev(() => !_hw.items && /まだ届いていません/.test(window.__TM)));
  // パソコン：ページを全部選んで（Ctrl+A）コピー → 貼り付け
  const sp = await A.ctx.newPage(); await sp.goto(SCHED);
  await sp.evaluate(() => { document.execCommand('selectAll'); document.execCommand('copy'); });
  const cp = await sp.evaluate(async () => { const it = (await navigator.clipboard.read())[0]; const g = async (t) => it.types.indexOf(t) >= 0 ? await (await it.getType(t)).text() : ''; return { html: await g('text/html'), text: await g('text/plain') }; });
  await pg.bringToFront();
  const paste = async (x) => { await ev((y) => { hwOpen(); var dt = new DataTransfer(); dt.setData('text/plain', y.text || ''); dt.setData('text/html', y.html); document.getElementById('hwIn').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, x); await wt(300); };
  await paste(cp);
  const it = await ev(() => _hw.items.map(x => ({ d: x.date, ed: x.endDate, t: x.time, e: x.end, ti: x.title, pl: x.place, m: x.memo, on: x.on, st: x.st })));
  const at = (d) => it.find(x => x.d === d) || {};
  c('ページ全体のコピーから読める：9件（空の日は出さない・3日続く予定は1つ）', it.length === 9, it.length + ' ' + it.map(x => x.d).join());
  c('名前・時間（略称・終わりは2時間半後）・会場・メモ', at('2027-01-05').ti === '日程' && at('2027-01-05').t === '20:00' && at('2027-01-05').e === '22:30' && at('2027-01-05').pl === '見本スペース' && /SP：架空 花子BD\nMC\/AC：見本\nオンライン：あり/.test(at('2027-01-05').m), JSON.stringify(at('2027-01-05')));
  c('3日続く予定は 1/21〜1/23 の1つ・時間なしは終日で入れる', at('2027-01-21').ed === '2027-01-23' && !at('2027-01-21').t && at('2027-01-21').on);
  c('(BR-T) は仮なので、最初はチェックなし・「(STAR FORMATION)・【TIARA】」は仮にしない', at('2027-01-04').on === false && at('2027-01-09').on === true && at('2027-01-09').ti === '(STAR FORMATION)・【TIARA】');
  c('点線は「／」で区切る', at('2027-01-25').ti === '日程／フレッシュEXP・※要予約', at('2027-01-25').ti);
  c('最初から「全員」が選ばれている・全部「新しい」', await ev(() => _hw.to === 'union' && /の全員/.test(document.querySelector('.hw-seg .on').textContent) && _hw.items.every(x => x.st === 'new')));
  await pg.screenshot({ path: OUT + '/hw957_new.png' });
  // 直してから入れる（1/11 の時間を 14:30 に）
  await ev(() => hwEd(_hw.items.find(x => x.date === '2027-01-11').i)); await wt(); await ev(() => { var i = document.querySelector('.hw-ed input[type=time]'); i.value = '14:30'; i.dispatchEvent(new Event('change')); }); await wt();
  await ev(() => hwSave()); await wt(400);
  const ud = () => ev(() => Object.keys(window.__FBDATA).filter(k => /^unions\/GRANT\/events\/ue_/.test(k)).map(k => window.__FBDATA[k]).sort((a, z) => a.date < z.date ? -1 : 1));
  let U = await ud(); const u = (d) => U.find(x => x.date === d) || {};
  c('全員のカレンダーに8件（仮はのぞく）・入れる前に確かめる', U.length === 8 && /「GRANT」の全員のカレンダーで、8件を入れる/.test(await ev(() => window.__CF)), U.length);
  c('入った中身：続く予定は終日・直した時間・日程表に書いてあった時間も覚えている', u('2027-01-21').allDay === true && u('2027-01-21').endDate === '2027-01-23' && u('2027-01-11').time === '14:30' && u('2027-01-11').endTime === '19:00' && u('2027-01-11').hwSrc.t === '15:00');
  c('自分のカレンダーにもすぐ出る', await ev(() => state.events.some(e => e._union && e.title === 'SEED-T')));
  // 同じ日程表をもう一度
  await paste(cp);
  c('もう一度読むと「もう入っている 8件」・入れる物は仮だけ（直した時間も「変わった」にしない）', await ev(() => _hw.items.filter(x => x.st === 'same').length === 8 && _hw.items.filter(x => x.st === 'chg').length === 0 && !_hw.gone.length && document.getElementById('hwGoBtn').disabled));
  await ev(() => hwClose());
  // 人がユニオン予定を直した（メモに書き足す）→ 日程表が変わった
  await ev(() => { var k = Object.keys(window.__FBDATA).find(x => /events\/ue_/.test(x) && window.__FBDATA[x].date === '2027-01-10'); window.__FBDATA[k].memo += '\n駐車場は裏です'; });
  const R2 = ROWS.map(r => r.slice()); const r2 = (d) => R2.find(r => r[0] === d);
  r2('1.10')[1] = '【EARLY LANDING】<br>T＆T①'; r2('1.10')[3] = '架空 次郎氏';                 // テーマと SP が後から決まった
  r2('1.7')[2] = '19:30-'; r2('1.7')[5] = '見本ホール';                                         // 時間と会場が変わった
  r2('1.11')[1] = ''; r2('1.11')[2] = ''; r2('1.11')[5] = '';                                   // 無くなった
  R2.push(['1.29', '見本の会', '13:00-']);                                                      // 足された
  await paste({ html: page0(R2) });
  const D = await ev(() => ({ chg: _hw.items.filter(x => x.st === 'chg').map(x => x.date + ':' + x.ch.map(y => y[0]).join('+')), nw: _hw.items.filter(x => x.st === 'new' && x.on).map(x => x.date), gone: _hw.gone.map(g => g.ref.date + ':' + g.on), btn: document.getElementById('hwGoBtn').textContent }));
  c('変わった・新しい・無くなった に分ける', D.chg.join() === '2027-01-07:t+p,2027-01-10:ti+sp' && D.nw.join() === '2027-01-29' && D.gone.join() === '2027-01-11:false', JSON.stringify(D));
  c('無くなった物は、最初はチェックなし（まちがって消さない）', D.btn === '入れる 1・直す 2', D.btn);
  await ev(() => hwGn(0)); await wt(); await ev(() => { document.querySelector('.hw-sh').scrollTop = 0; }); await pg.screenshot({ path: OUT + '/hw957_diff.png' });
  await ev(() => hwSave()); await wt(400); U = await ud();
  c('変わった所だけ直る（終わりも動く・書き足したメモは残る・SP は入る）', u('2027-01-07').time === '19:30' && u('2027-01-07').endTime === '22:00' && u('2027-01-07').place === '見本ホール' && u('2027-01-10').title === 'T&T①' && /^SP：架空 次郎氏\n/.test(u('2027-01-10').memo) && /駐車場は裏です/.test(u('2027-01-10').memo), JSON.stringify(u('2027-01-10')));
  c('無くなった予定が消え、新しい予定が入る（2つにならない）', U.length === 8 && !U.some(x => x.date === '2027-01-11') && !!u('2027-01-29').id);
  // Claude から届いた下書き（月の途中までの画像）
  await ev(() => { window.__FBDATA['maps/' + currentUser.uid + '/meta/hwDraft'] = { v: 1, ym: '2027-01', src: 'claude', from: '2027-01-01', to: '2027-01-10', at: '2026-12-25T00:00:00Z', rows: [{ d: '1.3', c: '見本の部屋', t: '', sp: '', mc: '', pl: '見本スペース', on: '' }, { d: '1.5', c: '【EARLY LANDING】\n日程の使い方①\n日程の使い方②', t: '20:00-', sp: '架空 花子BD', mc: '見本', pl: '見本スペース', on: '利用する' }, { d: '1.8', c: '見本の新しい会', t: '20:00-', sp: '', mc: '', pl: '', on: '' }] }; _hwDrAt = 0; hwDraftLoad(); }); await wt(300);
  c('Claude から届くと「1月の日程表 3件が届いています」', /1月の日程表 3件が届いています/.test(await ev(() => (document.getElementById('hwBn') || {}).textContent || '')));
  await pg.screenshot({ path: OUT + '/hw957_bn.png' });
  c('お知らせは、カレンダーの上に見えていて押せる（下に隠れない）', await ev(() => { var r = document.querySelector('#hwBn .tx').getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(e && e.closest('#hwBn')); }));
  await ev(() => document.querySelector('#hwBn .tx').click()); await wt(300);
  const G2 = await ev(() => ({ s: _hw.items.map(x => x.st).join(), g: _hw.gone.map(g => g.ref.date).join(), bn: !document.getElementById('hwBn'), t: document.getElementById('hwOv').textContent }));
  c('貼り付けた時と同じに見分ける・写っていない日（1/11 から後）は「無くなった」にしない', G2.s === 'same,same,new' && G2.g === '2027-01-07,2027-01-09,2027-01-10' && G2.bn && /Claude が画像から読み取りました/.test(G2.t), JSON.stringify([G2.s, G2.g]));
  await ev(() => hwSave()); await wt(400); U = await ud();
  c('入れたら下書きは消え、お知らせも消える', U.length === 9 && !(await ev(() => window.__FBDATA['maps/' + currentUser.uid + '/meta/hwDraft'])) && !(await ev(() => document.getElementById('hwBn') || document.getElementById('hwOv'))));
  // 自分だけ
  await paste({ html: page0([['1.12', '見本の自分の会', '10:00-12:30']]) }); await ev(() => hwTo('me')); await wt(300); await ev(() => hwSave()); await wt(300);
  const me = await ev(() => state.events.filter(e => !e._union && e.hwKey));
  c('「自分だけ」なら自分の予定に（種類はその他・終わりの時間も読む）', me.length === 1 && me[0].endTime === '12:30' && me[0].kind === 'その他' && (await ud()).length === 9);
  // v959: 略称・終わりの時刻・水色（1月の日程表に出てくる形で）
  const ab = await ev(() => { var R = function(d, c, t) { return { d: d, c: c, t: t || '' }; };
    return _hwItems({ ym: '2027-01', rows: [R('1.5', '【EARLY LANDING】\n日程の使い方①\n日程の使い方②', '20:00-'), R('1.7', 'P＆P①\nP＆P②', '20:00-'), R('1.9', '(STAR FORMATION)\n【TIARA】', '16:00-'), R('1.10', '【EARLY LANDING】', '18:30-'), R('1.11', 'SEED-T', '15:00-'),
      R('1.13', '【EARLY LANDING】\nT＆T①\nT＆T②', '20:00-'), R('1.16', '【SOCIALGOOD】DAY', '14:00-'), R('1.17', '【GROWTH LANDING】\nUNIVERSE RIDE', '13:00-'), R('1.24', '【GROWTH LANDING】\nTEAM RIDE', '13:00-'), R('1.25', '【GROWTH LANDING】\nTEAM RIDE', '13:00-15:00'), R('1.26', 'NSE-T②', '10:00-')] }).map(x => x.title + ' ' + x.time + '-' + x.end); });
  c('略称と終わり：日程・P&P・DAY・UR は19時・TR は20時・SEED-T は19時・ほかは2時間半後・表に終わりがあればそれ', ab.join(' | ') === '日程 20:00-22:30 | P&P 20:00-22:30 | (STAR FORMATION)・【TIARA】 16:00-18:30 | EARLY LANDING 18:30-21:00 | SEED-T 15:00-19:00 | T&T 20:00-22:30 | DAY 14:00-16:30 | UR 13:00-19:00 | TR 13:00-20:00 | TR 13:00-15:00 | NSE-T② 10:00-12:30', ab.join(' | '));
  c('入れた予定は全部水色', U.filter(x => x.hwKey).every(x => x.color === '#5AD7FF') && me[0].color === '#5AD7FF');
  // 前の版で入れた予定（元の名前・2時間・色なし）を読み直す
  const mg = await ev(() => {
    var raw = '【EARLY LANDING】日程の使い方①・日程の使い方②', o = (id, d, x) => Object.assign({ id: id, date: d, title: raw, time: '20:00', endTime: '22:00', color: '', place: '', memo: '', hwKey: _hwKey(d, raw), hwSrc: { ti: raw, t: '20:00', e: '', p: '', sp: '', mc: '', on: '', n: '', ed: '' } }, x || {});
    var row = (d) => ({ d: d, c: '【EARLY LANDING】\n日程の使い方①\n日程の使い方②', t: '20:00-' }), its = _hwItems({ ym: '2027-01', rows: [row('1.5'), row('1.6'), row('1.8')] });
    _hwDiff(its, [o('a', '2027-01-05'), o('b', '2027-01-06', { title: '自分で付けた名前', endTime: '21:00', color: '#111111' }), { id: 'h', date: '2027-01-08', title: '日程' }]);
    var p = _hwPatch(its[0]), e2 = Object.assign({}, o('a', '2027-01-05'), p), again = _hwItems({ ym: '2027-01', rows: [row('1.5')] }); _hwDiff(again, [e2]);
    return { st: its.map(x => x.st).join(), ch: its[0].ch.map(x => x[0]).join(), p: [p.title, p.endTime, p.color].join(), again: again[0].st };
  });
  c('前に入れた予定は「変わった」に出て直せる・人が直した物と手で入れた「日程」はさわらない・直した後は出ない', mg.st === 'chg,same,same' && mg.ch === 'nm,en,cl' && mg.p === '日程,22:30,#5AD7FF' && mg.again === 'same', JSON.stringify(mg));
  // 見比べられない時
  await ev(() => { window.__OB = _hwBase; _hwBase = () => Promise.reject(new Error('offline')); }); await paste(cp);
  c('今の予定を読めない時は、入れるボタンを出さない（2つ入るのを防ぐ）', await ev(() => _hw.st === 'err' && !document.getElementById('hwGoBtn') && /見比べられませんでした/.test(document.getElementById('hwOv').textContent)));
  await ev(() => { _hwBase = window.__OB; hwClose(); });
  // 手で直して保存しても、日程表の印が残る（消えると次に2つ入る）
  const kp = await ev(() => { var r = _unionRaw.find(x => x.hwKey); openEventModal; var g = document.getElementById('evTitle'); g.value = '手で直した名前'; document.getElementById('evDate').value = r.date; _unionSaveFromModal(r.id); var d = _unionRaw.find(x => x.id === r.id); return d.title === '手で直した名前' && !!d.hwKey && !!d.hwSrc; });
  c('ユニオン予定を手で直しても、日程表の印は残る', kp);
  const lt = await ev(() => { var P = _hwParse('2027年1月日程表\n1.8\nSEED-T\n15:00-\n見本ホール\n1.9\n【EARLY LANDING】\nT&T①\n20:00-', ''); return _hwItems(P).map(i => i.date + ' ' + i.time); });
  c('区切りのない文字でも、日付と時間は分かる', lt.join() === '2027-01-08 15:00,2027-01-09 20:00', lt.join());
  c('ページのエラーなし', !A.errs.length, A.errs.join(' / '));
  // パソコン・ダーク
  const B = await navPage(b, { w: 1280, dark: true }); await navGo(B.page); await B.page.evaluate(() => { setTheme('dark'); switchView('events'); setEventsMode('calendar'); }); await B.page.waitForTimeout(500);
  c('パソコン：「＋ 予定」のすぐ左に「日程表」・貼り付けが先', await B.page.evaluate(() => { var x = document.querySelector('#evCalendar .pcv-add').previousElementSibling; hwOpen(); var t = document.getElementById('hwOv').textContent; return x.classList.contains('hw-btn') && !!x.offsetParent && t.indexOf('パソコン：') < t.indexOf('スマホ：'); }));
  await B.page.waitForTimeout(300); await B.page.screenshot({ path: OUT + '/hw957_pc.png' });
  c('ページのエラーなし（パソコン）', !B.errs.length, B.errs.join(' / '));
  // 出ない人
  const C = await navPage(b, { tester: false }); await navGo(C.page); await C.page.evaluate(() => { switchView('events'); setEventsMode('calendar'); }); await C.page.waitForTimeout(400);
  c('テストの人でない時は出ない・開けない', await C.page.evaluate(() => { hwOpen(); openEventModal(null, '', '', 'event'); return !document.getElementById('evHwRow').offsetParent && !document.querySelector('.hw-btn') && !document.getElementById('hwOv'); }));
  c('テストの人でも、ユニオン予定を入れられない人には出ない', await pg.evaluate(() => { var o = window._canUnionEv; _canUnionEv = () => false; _hwSync(); hwOpen(); openEventModal(null, '', '', 'event'); var ok = !document.getElementById('evHwRow').offsetParent && !document.getElementById('hwOv'); closeEventModal(true); _canUnionEv = o; return ok; }));
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

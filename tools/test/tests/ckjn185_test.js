// 受付 v185：登録したら、すぐカードを使える（架空データ）
//   ① オーナーが「すぐ使える」をオン → 登録ページの説明・登録すると「カードを作っています」→ サーバーが作ったらカードに変わる
//   ② 1日の上限をこえた時の案内（受付で読めば登録できる）
//   ③ 受付：アプリで登録した人（来場0回）の、はじめての来場（来場1回目・最初のイベント・招待した人に「来てくれた」）
//   ④ 名簿に「アプリで登録・来場前」 ／ ⑤ オーナーの「💜 ユニオンごとの Beauty」（v199: すぐカードはユニオンごと）
const path = require('path');
const P = require('../lib/ckpage.js');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const OUT = path.join(__dirname, '../out');
const RK = 'r_aaaaaaaaaaaaaaaaaaaa', OWN = 'j2DPDAccCygHmR9i5K3bTvHnH0V2';
const join = { ['ckJoin/' + RK]: { kind: 'ref', union: 'ANTARES', refNo: 'P004', refName: 'ジェッ子 ちゃん' } };
(async () => {
  const b = await P.browser();
  // ①
  {
    const tok = '0123456789abcdef0123456789abcdef', uid = 'u17640000000001234';
    // サーバー（beautyJoin）が作るカード（カードに変わる時にページを読み直すので、はじめから入れておく）
    const o = await P.open(b, { hash: '#uj=' + RK, data: Object.assign({ 'checkinConfig/beauty': { instant: true },
      ['cards/' + tok]: { kind: 'user', no: uid, name: '見本 みどり', union: 'ANTARES', referrer: 'ジェッ子 ちゃん', referrerNo: 'P004', active: true, visits: 0 }, ['cardClaims/' + uid]: { t: tok } }, join), wait: 1800 });
    c('登録ページ：「すぐにあなたのカードが使えます」', /登録すると、すぐにあなたのカードが使えます/.test(await o.ev(`document.getElementById('jnHow').textContent`)));
    await o.ev(`(function(){ document.getElementById('jnSei').value='見本 みどり'; document.getElementById('jnOk').checked=true; document.getElementById('jnGo').click(); })()`); await o.wt(900);
    const id = await o.ev(`(location.hash.match(/ua=([a-z0-9]{24})/)||[])[1]||''`);
    const t1 = await o.ev(`document.getElementById('joinBox').innerText`);
    c('登録すると「カードを作っています」（受付票の QR は、変わらない時のために残す）', /あなたのカードを作っています/.test(t1) && /変わらない時は、受付でこの画面を見せて/.test(t1) && !!(await o.ev(`!!document.getElementById('jnQr')`)), t1);
    await o.page.screenshot({ path: OUT + '/ckjn185_making.png' });
    // サーバー（beautyJoin）がカードを作った、とする
    await o.ev(`(function(){ var a = window.__FBDATA['ckApply/${id}']; a.st = 'done'; a.tok = '${tok}'; a.uid = '${uid}'; })()`);
    await o.ev(`document.getElementById('jnRe').click()`); await o.wt(2500);
    c('作られたら、そのままカードになる', (await o.ev(`location.hash`)) === '#c=' + tok && /NAVIGATOR Beauty/.test(await o.ev(`document.body.innerText`)) && /はじめる/.test(await o.ev(`document.body.innerText`)) && !/無効/.test(await o.ev(`document.body.innerText`)), await o.ev(`location.hash + ' ' + document.body.innerText.slice(0, 200)`));
    await o.page.screenshot({ path: OUT + '/ckjn185_card.png' });
    c('エラーなし（登録）', !o.errs.length, o.errs.join(' / '));
    await o.ctx.close();
  }
  // ②
  {
    const id = 'limitlimitlimitlimitlimi';
    const o = await P.open(b, { hash: '#ua=' + id, data: Object.assign({ 'checkinConfig/beauty': { instant: true },
      ['ckApply/' + id]: { join: RK, name: '見本 あおい', union: 'ANTARES', refNo: 'P004', refName: 'ジェッ子 ちゃん', st: 'ng', ng: 'limit', at: new Date().toISOString() } }, join), wait: 1800 });
    const t = await o.ev(`document.getElementById('joinBox').innerText`);
    c('1日の上限をこえた時：案内と受付票（受付で読めば登録できる）', /このリンクからの登録がいっぱい/.test(t) && !!(await o.ev(`!!document.getElementById('jnQr')`)) && !/カードを作っています/.test(t), t);
    await o.ctx.close();
  }
  // ③④⑤ 受付（練習モード）
  {
    const { ctx, page, ev, wt, errs } = await P.open(b, { expose: true, data: { 'checkinUnions/GRANT': { name: 'GRANT', unionAdmins: [OWN] }, 'checkinConfig/beauty': { testers: [] } } });
    await ev('window.__ck.practiceStart()'); await wt(1500);
    await ev(`[].forEach.call(document.querySelectorAll('button'),function(b){ if(/^OK/.test(b.textContent.trim()) && b.offsetParent) b.click(); })`);
    const un = await ev(`window.__ck.rec().ev.unions[0]`), evId = await ev(`window.__ck.rec().ev.id`);
    const U = 'u17640000000005678', T = 'abcdefabcdefabcdefabcdefabcdef12', INV = 'u17600000000001111', TI = 'fedcbafedcbafedcbafedcbafedcba98';
    const put = (p, d) => { const [cl, id] = p.split('/'); return ev(`window.__ck.db().collection('${cl}').doc('${id}').set(${JSON.stringify(d)})`); };
    await put('checkinUsers/' + U, { uid: U, name: '見本 みどり', union: un, referrer: 'ジェッ子 ちゃん', referrerNo: 'P004', cardToken: T, active: true, visits: 0, firstEv: '', lastEv: '', lastAt: Date.now(), createdBy: 'self', invUid: INV, invName: '見本 はなこ' });
    await put('cards/' + T, { kind: 'user', no: U, name: '見本 みどり', union: un, referrer: 'ジェッ子 ちゃん', referrerNo: 'P004', active: true, visits: 0, invUid: INV });
    await put('cardClaims/' + U, { t: T });
    await put('cards/' + TI, { kind: 'user', no: INV, name: '見本 はなこ', union: un, active: true, visits: 3 });
    await put('cardClaims/' + INV, { t: TI });
    await ev(`window.__ck.scan('u:${U}:${T.slice(0, 6)}', 'scan')`); await wt(900);
    const st = await ev(`document.getElementById('stageBody').innerText`);
    c('アプリで登録した人の、はじめての受付：「来場 1回目」', /見本 みどり/.test(st) && /来場 1回目/.test(st), st);
    const got = JSON.parse(await ev(`Promise.all([window.__ck.db().collection('checkinUsers').doc('${U}').get(), window.__ck.db().collection('cards').doc('${TI}').get()]).then(function(a){ return JSON.stringify({ u: a[0].data(), inv: a[1].data() }); })`));
    c('最初のイベントが入る・来場が1回に', got.u.firstEv === evId && got.u.visits === 1, JSON.stringify(got.u));
    c('招待した人のカードに「来てくれた」', !!got.inv['inv_' + U] && got.inv['inv_' + U].n === '見本 みどり', JSON.stringify(got.inv));
    await page.screenshot({ path: OUT + '/ckjn185_desk.png' });
    c('エラーなし（受付）', !errs.length, errs.join(' / '));
    await ctx.close();
  }
  {
    const data = { 'checkinUnions/GRANT': { name: 'GRANT', unionAdmins: [OWN] }, 'checkinConfig/beauty': { testers: [] },
      'checkinUsers/u17640000000005678': { uid: 'u17640000000005678', name: '見本 みどり', union: 'GRANT', referrer: 'ジェッ子 ちゃん', referrerNo: 'P004', active: true, visits: 0, createdBy: 'self', lastAt: Date.now() },
      'checkinUsers/u17600000000001111': { uid: 'u17600000000001111', name: '見本 はなこ', union: 'GRANT', referrer: 'ジェッ子 ちゃん', active: true, visits: 3, createdBy: 'x', lastAt: Date.now() } };
    const { ctx, page, ev, wt, errs } = await P.open(b, { data });
    await page.addStyleTag({ content: '#toast,#rnPopOv,#gxHint{display:none!important}' });
    await ev(`document.querySelector('nav button[data-pane="pRoster"]').click()`); await wt(600);
    await ev(`document.querySelector('#rosterKind [data-k="user"]').click()`); await wt(900);
    const rt = await ev(`document.getElementById('pRoster').innerText`);
    c('ユーザーの名簿に入る・「アプリで登録・来場前」の印（来た人は来場回数）', /見本 みどり[\s\S]*アプリで登録・来場前/.test(rt) && /来場 3回/.test(rt), rt.slice(0, 400));
    // v186: 編集に会員番号（相談を出す「試す会員番号」に入れる）
    await ev(`document.querySelector('#pRoster [data-ua="edit"][data-uid="u17640000000005678"]').click()`); await wt(300);
    c('（v186）名簿の「ユーザー」の編集に会員番号とコピー', (await ev(`document.getElementById('ueNo').textContent`)) === 'u17640000000005678' && !!(await ev(`!!document.getElementById('ueNoCp')`)));
    await page.screenshot({ path: OUT + '/ckjn186_no.png' });
    await ev(`document.getElementById('ueCancel').click()`);
    await ev(`document.querySelector('nav button[data-pane="pBeauty"]').click()`); await wt(900);
    const jt = await ev(`document.getElementById('btJn').innerText`);
    c('オーナー：「💜 ユニオンごとの Beauty」（いまはすぐカードがオフ）', /の Beauty の設定/.test(jt) && /全部のユニオン/.test(jt) && /すぐカード オフ/.test(jt), jt);
    await ev(`document.getElementById('btBunGo').click()`); await wt(600);
    const ix = await ev(`[].map.call(document.querySelectorAll('.bun-n'), function(t){ return t.textContent; }).indexOf('GRANT')`);
    await ev(`document.getElementById('bun_${ix}_instant').click()`);
    await page.locator('.modal').screenshot({ path: OUT + '/ckjn185_bun.png' });
    await ev(`document.getElementById('bunGo').click()`); await wt(500);
    const un = JSON.parse(await ev(`JSON.stringify(window.__FBDATA['checkinConfig/beauty'].un || null)`));
    c('表で GRANT の「すぐカード」をオンにして保存 → ユニオンごとに入る', un && un.GRANT && un.GRANT.instant === true && /すぐカード オン/.test(await ev(`document.getElementById('btJn').innerText`)), JSON.stringify(un));
    await page.locator('#btJn').screenshot({ path: OUT + '/ckjn185_switch.png' });
    c('エラーなし（名簿・スイッチ）', !errs.length, errs.join(' / '));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? 'FAIL ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('exception', e); process.exit(1); });

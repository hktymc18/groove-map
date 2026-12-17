// 2026-12：💬 マイハタボの頭（functions/hat.js）。にせのデータベース・にせの Claude（架空データ。お金はかからない）
//   使える人だけ・キャラ・話す・会話の記録・1日の上限・覚え書き・振り返り・断られた時
const path = require('path');
const H = require(path.join(__dirname, '../../../functions/hat.js'));
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
function fakeDb(store) {
  const cp = (d) => d === undefined ? undefined : JSON.parse(JSON.stringify(d));
  const reads = { n: 0 };
  return {
    reads,
    doc: (p) => ({
      path: p,
      get: async () => { reads.n++; return { id: p.split('/').pop(), exists: store[p] !== undefined, data: () => cp(store[p]) }; },
      set: async (d) => { store[p] = cp(d); },
      delete: async () => { delete store[p]; }
    })
  };
}
// にせの Claude：呼ばれた中身を残し、決めた返事を返す
function fakeClaude(answer) {
  const calls = [];
  const fn = async (params) => { calls.push(params); return answer(params, calls.length); };
  fn.calls = calls;
  return fn;
}
const say = (t) => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: t }], usage: { input_tokens: 100, output_tokens: 20 } });
const err = async (p) => { try { await p; return null; } catch (e) { return e; } };
const OWNER = H.OWNERS[0];
const NOW = Date.UTC(2026, 11, 17, 3, 0); // 2026-12-17 12:00 JST
(async () => {
  const store = {
    'users/me': { name: '見本 花子', status: 'active' },
    'users/me2': { name: '見本 次郎', status: 'active' },
    'users/none': { name: '見本 未登録', status: 'active' },
    'users/off': { name: '見本 退会', status: 'disabled' },
    'users/roster': { name: '見本 名簿', status: 'active', ckNo: 'X1' },
    ['users/' + OWNER]: { name: '見本 オーナー', status: 'active' },
    'users/mgr': { name: '見本 運ぶ人', status: 'active' },
    'checkinMembers/X1': { no: 'X1', active: false },
    'hatAccess/me': { name: '見本', mgr: false },
    'hatAccess/me2': { name: '見本', mgr: false },
    'hatAccess/off': { name: '見本', mgr: false },
    'hatAccess/roster': { name: '見本', mgr: false },
    'hatAccess/mgr': { name: '見本', mgr: true },
    'hatChars/c1': { name: '初めて話を聞くお客さん役', role: 'partner', prompt: '架空のお客さん。少し疑い深い。', rubric: '相手の話を先に聞けたか', pub: true },
    'hatChars/draft': { name: '準備中のキャラ', role: 'partner', prompt: '下書き', pub: false }
  };
  const db = fakeDb(store);
  const cl = fakeClaude((p, i) => say('こんにちは。どんなお話ですか？（' + i + '）'));
  const D = (o) => Object.assign({ claude: cl, now: NOW }, o || {});
  const code = async (uid, data, deps) => { const e = await err(H.handle(db, uid, data, D(deps))); return e ? e.code : 'ok'; };

  // ── 使える人 ──
  c('使える人に入っていない人は断る', await code('none', { cid: 'c1', text: 'こんにちは' }) === 'permission-denied');
  c('退会（無効）の人は断る', await code('off', { cid: 'c1', text: 'こんにちは' }) === 'permission-denied');
  c('名簿で無効の人は断る', await code('roster', { cid: 'c1', text: 'こんにちは' }) === 'permission-denied');
  c('アカウントの無い人は断る', await code('ghost', { cid: 'c1', text: 'こんにちは' }) === 'permission-denied');
  c('断った時は Claude を呼ばない（お金がかからない）', cl.calls.length === 0);
  c('オーナーは hatAccess が無くても使える', await code(OWNER, { cid: 'c1', text: 'こんにちは' }) === 'ok');

  // ── キャラ ──
  c('無いキャラは not-found', await code('me', { cid: 'nope', text: 'こんにちは' }) === 'not-found');
  c('おかしなキャラの指定は invalid-argument', await code('me', { cid: '../users/me', text: 'こんにちは' }) === 'invalid-argument');
  c('会員は準備中（非公開）のキャラと話せない', await code('me', { cid: 'draft', text: 'こんにちは' }) === 'not-found');
  c('運ぶ人は準備中のキャラと話せる（試すため）', await code('mgr', { cid: 'draft', text: 'こんにちは' }) === 'ok');

  // ── 送る言葉 ──
  c('空の言葉は invalid-argument', await code('me', { cid: 'c1', text: '   ' }) === 'invalid-argument');
  c('長すぎる言葉は invalid-argument', await code('me', { cid: 'c1', text: 'あ'.repeat(H.TEXT_MAX + 1) }) === 'invalid-argument');
  c('知らない操作は invalid-argument', await code('me', { cid: 'c1', op: 'hack' }) === 'invalid-argument');

  // ── 話す ──
  const before = cl.calls.length;
  const r1 = await H.handle(db, 'me', { cid: 'c1', text: '新しい商品の話を聞いてもらえますか' }, D());
  const p1 = cl.calls[before];
  c('返事が返る（考えの部分は返さない）', /^こんにちは。どんなお話ですか？/.test(r1.reply));
  c('モデルは ' + H.MODEL, p1.model === H.MODEL);
  c('決まり（収入の約束・効き目を言わない）が最初に付く', /稼げる/.test(p1.system[0].text) && /効く/.test(p1.system[0].text));
  c('キャラの設定文が付き、そこまでを使い回す印（cache_control）', /疑い深い/.test(p1.system[1].text) && p1.system[1].cache_control && p1.system[1].cache_control.type === 'ephemeral');
  c('名前が渡る・覚え書きがまだ無いと伝える', /見本 花子/.test(p1.system[2].text) && /まだ覚えていること/.test(p1.system[2].text));
  c('最後の発言が今送った言葉', p1.messages[p1.messages.length - 1].content === '新しい商品の話を聞いてもらえますか' && p1.messages[p1.messages.length - 1].role === 'user');
  const th = store['hatThreads/me_c1'];
  c('会話の記録に本人と返事の2つ', th && th.msgs.length === 2 && th.msgs[0].r === 'u' && th.msgs[1].r === 'a' && th.uid === 'me' && th.cid === 'c1' && th.n === 1);
  c('使った量を数える（回数・トークン）', store['hatUse/me_20261217'].n === 1 && store['hatUse/me_20261217'].inTok === 100 && store['hatUse/me_20261217'].outTok === 20);
  c('残りの回数を返す', r1.left === H.DAILY_MAX - 1);
  c('ほかの人の会話は混ざらない', !store['hatThreads/me2_c1']);
  await H.handle(db, 'me2', { cid: 'c1', text: '別の人です' }, D());
  c('別の人は別の記録', store['hatThreads/me2_c1'].msgs.length === 2 && store['hatThreads/me_c1'].msgs.length === 2);

  // ── 覚え書き（MEMO_EVERY 回ごと） ──
  const cm = fakeClaude((p) => p.system === undefined || typeof p.system === 'string' ? say('・呼び名：花子さん\n・目標：初回の説明を短くする') : say('なるほど。'));
  for (let i = 2; i <= H.MEMO_EVERY; i++) await H.handle(db, 'me', { cid: 'c1', text: '練習' + i }, D({ claude: cm }));
  const memoCall = cm.calls.find((p) => typeof p.system === 'string');
  c(H.MEMO_EVERY + '回話すと覚え書きを書き直す', !!memoCall && store['hatMemo/me'] && /花子さん/.test(store['hatMemo/me'].text));
  c('覚え書きは短い（' + H.MEMO_MAX + '字まで）', store['hatMemo/me'].text.length <= H.MEMO_MAX);
  c('覚え書きを書く時は実在のお客さんの名前を残さない決まり', /実在のお客さん/.test(memoCall.system));
  await H.handle(db, 'me', { cid: 'c1', text: '覚えてる？' }, D({ claude: cm }));
  const last = cm.calls[cm.calls.length - 1];
  c('次の返事から覚え書きが渡る', /花子さん/.test(last.system[2].text));

  // ── 会話の記録の長さ ──
  const cl2 = fakeClaude(() => say('はい'));
  for (let i = 0; i < 30; i++) await H.handle(db, 'me2', { cid: 'c1', text: 'くり返し' + i }, D({ claude: cl2 }));
  const p2 = cl2.calls.filter((p) => Array.isArray(p.system)).pop();
  c('記録は ' + H.KEEP + ' 件まで', store['hatThreads/me2_c1'].msgs.length === H.KEEP);
  c('Claude に渡すのは最近の分だけ（' + H.SEND + '件＋今の言葉）', p2.messages.length <= H.SEND + 1);
  c('渡す並びの先頭は本人の発言', p2.messages[0].role === 'user');

  // ── 1日の上限 ──
  store['hatUse/me2_20261217'].n = H.DAILY_MAX;
  const n0 = cl2.calls.length;
  c('1日の上限を超えると resource-exhausted', await code('me2', { cid: 'c1', text: 'まだ話したい' }, { claude: cl2 }) === 'resource-exhausted');
  c('上限の時は Claude を呼ばない', cl2.calls.length === n0);
  c('次の日はまた話せる', await code('me2', { cid: 'c1', text: '翌日' }, { claude: cl2, now: NOW + 86400e3 }) === 'ok');

  // ── 断られた時 ──
  const cr = fakeClaude(() => ({ stop_reason: 'refusal', content: [], usage: { input_tokens: 10, output_tokens: 0 } }));
  const rr = await H.handle(db, 'me', { cid: 'c1', text: '架空の質問' }, D({ claude: cr }));
  c('断られた時は決まった言葉を返す', /答えられません/.test(rr.reply));

  // ── 振り返り ──
  c('話していないと振り返りはできない', await code('mgr', { cid: 'c1', op: 'review' }) === 'failed-precondition');
  const rv = fakeClaude((p) => p.output_config && p.output_config.format
    ? say(JSON.stringify({ summary: '落ち着いて話せました', good: ['先に質問した', '笑顔', '短く話した', '4つ目は捨てる'], fix: ['「必ず稼げる」は言わない'], next: ['相手の話を3回聞く'] }))
    : say('・次の練習：相手の話を3回聞く'));
  const r3 = await H.handle(db, 'me', { cid: 'c1', op: 'review' }, D({ claude: rv, now: NOW + 1000 }));
  const rp = rv.calls[0];
  c('振り返りは決まった形（json_schema）で頼む', rp.output_config.format.type === 'json_schema' && rp.output_config.format.schema.required.join() === 'summary,good,fix,next');
  c('キャラの見る所（rubric）が渡る', /相手の話を先に聞けたか/.test(rp.system));
  c('会話が渡る（本人とキャラの発言）', /本人：/.test(rp.messages[0].content));
  c('良かった所などは3つまで', r3.good.length === 3 && r3.fix.length === 1 && r3.next.length === 1 && r3.summary === '落ち着いて話せました');
  c('振り返りを残す', store['hatReviews/me_' + (NOW + 1000)] && store['hatReviews/me_' + (NOW + 1000)].uid === 'me');
  c('振り返りのあと覚え書きも書き直す', /3回聞く/.test(store['hatMemo/me'].text));
  const bad = fakeClaude(() => say('JSONではない'));
  c('振り返りの形が壊れていたら unavailable（残さない）', await code('me', { cid: 'c1', op: 'review' }, { claude: bad, now: NOW + 2000 }) === 'unavailable' && !store['hatReviews/me_' + (NOW + 2000)]);

  // ── 小物 ──
  c('日本時間の日付（UTC 15:30 は翌日）', H.jstDay(Date.UTC(2026, 11, 17, 15, 30)) === '20261218');
  console.log(fails ? 'NG ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + (e && e.stack)); process.exit(1); });

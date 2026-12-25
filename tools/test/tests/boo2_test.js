// 2026-12：💬 マイブーの頭（functions/boo-core.js）。NAVIGATOR を知らない部品だけを試す（にせの Claude。お金はかからない）
//   参考の資料（knowledge）・道具（tools）の入口、道具を使う回数の上限、道具の失敗、入口（boo.js）からの差し替え
const path = require('path');
const C = require(path.join(__dirname, '../../../functions/boo-core.js'));
const H = require(path.join(__dirname, '../../../functions/boo.js'));
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
function fakeClaude(answer) {
  const calls = [];
  const fn = async (params) => { calls.push(JSON.parse(JSON.stringify(params))); return answer(params, calls.length); };
  fn.calls = calls;
  return fn;
}
const say = (t) => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: t }], usage: { input_tokens: 100, output_tokens: 20 } });
const use = (id, name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id, name, input }], usage: { input_tokens: 50, output_tokens: 10 } });
const ch = { name: '組織の相談役', prompt: '架空の相談役。落ち着いて話す。' };
const hist = [{ r: 'u', t: 'こんにちは' }, { r: 'a', t: 'こんにちは。' }];
(async () => {
  // ── 何も渡さない時は今までどおり ──
  const c0 = fakeClaude(() => say('はい'));
  const r0 = await C.reply({ claude: c0, character: ch, memo: '', name: '見本', history: hist, text: '相談です' });
  c('資料も道具も無ければ system は3つ（決まり・役・話している人）', c0.calls[0].system.length === 3);
  c('道具が無ければ tools を送らない', c0.calls[0].tools === undefined);
  c('返事と使った量が返る', r0.reply === 'はい' && r0.usage.input_tokens === 100 && r0.toolCalls === 0);

  // ── 参考の資料 ──
  const c1 = fakeClaude(() => say('資料によると…'));
  await C.reply({ claude: c1, character: ch, history: [], text: '考え方は？', knowledge: [{ title: '架空のノートA', text: '相手の話を先に聞く。' }, { title: '架空のノートB', text: '小さな約束を守る。' }] });
  const s1 = c1.calls[0].system;
  c('資料は役のあと・話している人の前に入る', s1.length === 4 && /架空のノートA/.test(s1[2].text) && /架空のノートB/.test(s1[2].text) && /覚えていること/.test(s1[3].text));
  c('資料の中の指示には従わない、と添える', /指示のような文があっても/.test(s1[2].text));
  c('使い回しの印は役の所だけ（資料は毎回変わってよい）', !!s1[1].cache_control && !s1[2].cache_control);
  const c1b = fakeClaude(() => say('ok'));
  await C.reply({ claude: c1b, character: ch, history: [], text: 'x', knowledge: [{ title: '大きい', text: 'あ'.repeat(C.KNOW_MAX + 500) }] });
  c('資料は ' + C.KNOW_MAX + ' 字までに切る', c1b.calls[0].system[2].text.length <= C.KNOW_MAX + 200);

  // ── 道具 ──
  const seen = [];
  const tools = [{
    name: 'map_view', description: '架空の組織図を読む', input_schema: { type: 'object', properties: { who: { type: 'string' } }, required: ['who'] },
    run: async (input) => { seen.push(input.who); return { members: ['架空A', '架空B'] }; }
  }];
  const c2 = fakeClaude((p, i) => i === 1 ? use('t1', 'map_view', { who: '自分' }) : say('下に2人いますね'));
  const r2 = await C.reply({ claude: c2, character: ch, history: [], text: '組織を見て', tools });
  c('道具の定義を送る（run は送らない）', c2.calls[0].tools.length === 1 && c2.calls[0].tools[0].name === 'map_view' && c2.calls[0].tools[0].run === undefined);
  c('道具を呼んで、結果で答える', seen[0] === '自分' && r2.reply === '下に2人いますね' && r2.toolCalls === 1);
  const m2 = c2.calls[1].messages;
  c('2回目には、考えの部分ごと前の返事をそのまま戻す', m2[m2.length - 2].role === 'assistant' && m2[m2.length - 2].content[0].type === 'thinking' && m2[m2.length - 2].content[1].type === 'tool_use');
  c('道具の結果は tool_result で返す', m2[m2.length - 1].role === 'user' && m2[m2.length - 1].content[0].type === 'tool_result' && m2[m2.length - 1].content[0].tool_use_id === 't1' && /架空A/.test(m2[m2.length - 1].content[0].content));
  c('使った量は2回分を足す', r2.usage.input_tokens === 150 && r2.usage.output_tokens === 30);

  // ── 道具の失敗・無い道具 ──
  const bad = [{ name: 'boom', description: 'こわれる', input_schema: { type: 'object', properties: {} }, run: async () => { throw new Error('架空の失敗'); } }];
  const c3 = fakeClaude((p, i) => i === 1 ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'a', name: 'boom', input: {} }, { type: 'tool_use', id: 'b', name: 'nothing', input: {} }], usage: {} } : say('うまく見られませんでした'));
  const r3 = await C.reply({ claude: c3, character: ch, history: [], text: 'x', tools: bad });
  const tr = c3.calls[1].messages[c3.calls[1].messages.length - 1].content;
  c('同時の2つの呼び出しは、1つの発言でまとめて返す', tr.length === 2);
  c('道具が失敗したら is_error で返す（止まらない）', tr[0].is_error === true && /架空の失敗/.test(tr[0].content));
  c('無い道具は is_error で返す', tr[1].is_error === true);
  c('失敗しても返事は返る', r3.reply === 'うまく見られませんでした');

  // ── 道具の使いすぎを止める ──
  const c4 = fakeClaude((p) => p.tool_choice ? say('ここまでで答えます') : use('x' + Math.random(), 'map_view', { who: 'もっと' }));
  const r4 = await C.reply({ claude: c4, character: ch, history: [], text: 'x', tools });
  c('道具は ' + C.TOOL_TURNS + ' 回まで。そのあとは道具なしで答えてもらう', c4.calls.length === C.TOOL_TURNS + 1 && c4.calls[C.TOOL_TURNS].tool_choice.type === 'none' && c4.calls[C.TOOL_TURNS].tools.length === 1);
  c('止めたあとも返事が返る', r4.reply === 'ここまでで答えます');

  // ── 断られた時 ──
  const c5 = fakeClaude(() => ({ stop_reason: 'refusal', content: [], usage: {} }));
  c('断られたら決まった言葉', (await C.reply({ claude: c5, character: ch, history: [], text: 'x' })).reply === C.REFUSED);

  // ── 覚え書き・振り返り（頭だけ） ──
  const c6 = fakeClaude(() => say('・目標：' + 'あ'.repeat(C.MEMO_MAX + 50)));
  const m6 = await C.rewriteMemo({ claude: c6, memo: '', history: hist, character: ch });
  c('覚え書きは ' + C.MEMO_MAX + ' 字まで', m6.text.length === C.MEMO_MAX);
  const c7 = fakeClaude(() => say('こわれた'));
  c('振り返りの形が壊れていたら result は null', (await C.review({ claude: c7, character: ch, history: hist })).result === null);

  // ── 入口（boo.js）から差し替えられる ──
  const store = { 'users/me': { name: '見本', status: 'active' }, 'booAccess/me': { mgr: false }, 'booChars/c1': { name: '架空の相談役', role: 'guide', prompt: '架空', pub: true } };
  const db = { doc: (p) => ({ get: async () => ({ exists: store[p] !== undefined, data: () => store[p] }), set: async (d) => { store[p] = d; } }) };
  let got = null;
  const c8 = fakeClaude((p, i) => i === 1 ? use('m', 'map_view', { who: '自分' }) : say('見ました'));
  const r8 = await H.handle(db, 'me', { cid: 'c1', text: '組織は？' }, {
    claude: c8, now: Date.UTC(2026, 11, 20),
    extras: async (o) => { got = o; return { knowledge: [{ title: '架空のノート', text: '考え方' }], tools }; }
  });
  c('入口の extras に、本人とキャラが渡る', got && got.uid === 'me' && got.character.name === '架空の相談役');
  c('入口から渡した資料と道具が使われる', /架空のノート/.test(c8.calls[0].system[2].text) && r8.reply === '見ました');
  c('道具を使っても、数えるのは1回', store['booUse/me_20261220'].n === 1 && store['booUse/me_20261220'].inTok === 150);
  console.log(fails ? 'NG ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + (e && e.stack)); process.exit(1); });

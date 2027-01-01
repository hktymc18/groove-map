// 2026-12：💬 マイブーの1往復をまとめる関数（functions/boo.js の turn・warm、boo-voice.js の feeder）。にせのデータベース・Claude・声。お金はかからない
const path = require('path'), F = path.join(__dirname, '../../../functions/');
const V = require(F + 'boo-voice.js'), B = require(F + 'boo.js'), C = require(F + 'boo-core.js');
let fails = 0;
const c = (n, ok, x) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || x === undefined ? '' : '  ' + JSON.stringify(x))); if (!ok) fails++; };
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.boo ? e.code : 'throw:' + e.message; } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const wav = (sec) => { const n = Math.floor(sec * 32000), b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.write('WAVEfmt ', 8); return b.toString('base64'); };
const NOW = Date.UTC(2026, 11, 29, 3), DAY = '20261229', VP = 'booUse/me_' + DAY + '_v';
function mk(over) {
  const d = Object.assign({ 'users/me': { name: '見本', status: 'active' }, 'booAccess/me': { mgr: false }, 'users/none': { name: '見本3', status: 'active' },
    'booChars/c1': { name: '架空', role: 'partner', prompt: 'x', pub: true, voice: 'google:Puck' }, 'booChars/c9': { name: '準備中', role: 'partner', prompt: 'x', pub: false } }, over);
  let now = 0, max = 0;
  return { d, peak: () => max, doc: (p) => ({ get: async () => { max = Math.max(max, ++now); await wait(5); now--; return { exists: d[p] !== undefined, data: () => JSON.parse(JSON.stringify(d[p])) }; }, set: async (v) => { await wait(1); d[p] = JSON.parse(JSON.stringify(v)); } }) };
}
const TXT = ['うーん', '。乾燥が', '気になるんです', 'よね。でも、高いのは', 'ちょっと。'];
function mkdeps(o) {
  const log = { hear: 0, say: [], claude: [], ev: [] };
  return Object.assign({ log, now: NOW,
    claude: async (p, onText) => { log.claude.push(p); for (const t of TXT) { await wait(8); if (onText) onText(t); } log.ev.push('claude end'); return { stop_reason: 'end_turn', content: [{ type: 'text', text: TXT.join('') }], usage: { input_tokens: 10, output_tokens: 5 } }; },
    voice: { hear: async () => { log.hear++; return ' 聞き取った言葉 '; }, engines: { google: async (x) => { log.say.push(x); return 'mp3:' + x.text; } } } }, o);
}
const go = async (db, uid, data, d) => { const out = []; await B.turn(db, uid, data, d, (e) => { out.push(e); d.log.ev.push(e.k); }); return out; };
(async () => {
  // 文の切り出し
  const feed = (list) => { const out = [], f = V.feeder((t) => out.push(t)); list.forEach((x) => f.push(x)); const e = f.end(); return { out, e }; };
  c('文ができるたびに出す（最初は短くても）', eq(feed(TXT).out, ['うーん。', '乾燥が気になるんですよね。', 'でも、高いのはちょっと。']), feed(TXT).out);
  c('1文字ずつ届いても同じ', eq(feed(TXT.join('').split('')).out, feed(TXT).out));
  c('かっこ・「！？」の途中で切らない', eq(feed('「本当ですか！？」と聞いたんです。そうしたら笑って。'.split('')).out, ['「本当ですか！？」', 'と聞いたんです。', 'そうしたら笑って。']), feed('「本当ですか！？」と聞いたんです。そうしたら笑って。'.split('')).out);
  c('2つめからは、短い文を次とくっつける', eq(feed(['はい。ええ。そうなんですね、わかります。']).out, ['はい。', 'ええ。そうなんですね、わかります。']));
  c('句点が無くても最後に出す・記号だけは出さない', eq(feed(['気になります']).out, ['気になります']) && eq(feed(['…😊']).out, []));
  c('最初が長い時は「、」で切って、先に声にする（1文字ずつでも同じ）', eq(feed('それやったら、ニュースを見るのが早いで。あとは検索やね、たぶん。'.split('')).out, ['それやったら、', 'ニュースを見るのが早いで。', 'あとは検索やね、たぶん。']), feed('それやったら、ニュースを見るのが早いで。あとは検索やね、たぶん。'.split('')).out);
  c('Yahoo! とかっこの中では切らない', eq(feed('ニュースアプリ（Yahoo!ニュース、NHKなど）を開いて、上から見ます。'.split('')).out, ['ニュースアプリ（Yahoo!ニュース、NHKなど）を開いて、', '上から見ます。']), feed('ニュースアプリ（Yahoo!ニュース、NHKなど）を開いて、上から見ます。'.split('')).out);
  const long = feed(['これは長い架空の文です。'.repeat(200)]);
  c('8つ・' + V.SAY_MAX + '字まで', long.out.length <= 8 && long.e.chars <= V.SAY_MAX && long.out.join('').length === long.e.chars);

  // 声の1往復
  let db = mk(), d = mkdeps(), ev = await go(db, 'me', { cid: 'c1', audio: wav(2.4), voice: true, nod: 0 }, d);
  const done = ev[ev.length - 1];
  c('聞き取り → 文字 → 声 → おしまい の順', ev[0].k === 'heard' && ev[0].text === '聞き取った言葉' && done.k === 'done' && done.reply === TXT.join(''), ev.map((x) => x.k));
  c('返事を書き終える前に、最初の声が出る', d.log.ev.indexOf('a') > 0 && d.log.ev.indexOf('a') < d.log.ev.indexOf('claude end'), d.log.ev);
  c('文字は少しずつ届き、つなぐと返事になる', ev.filter((x) => x.k === 't').map((x) => x.d).join('') === done.reply);
  c('声はキャラの声・番号つき', eq(ev.filter((x) => x.k === 'a').sort((x, y) => x.i - y.i).map((x) => x.a), ['mp3:うーん。', 'mp3:乾燥が気になるんですよね。', 'mp3:でも、高いのはちょっと。']) && d.log.say.every((x) => x.voice === 'Puck') && done.parts === 3);
  c('データベースは同時に読む', db.peak() >= 6, db.peak());
  c('会話を残す（録音は残さない）', eq(db.d['booThreads/me_c1'].msgs.map((m) => m.t), ['聞き取った言葉', TXT.join('')]) && db.d['booThreads/me_c1'].n === 1 && !/UklG/.test(JSON.stringify(db.d)));
  c('回数・秒・文字数を数える', db.d['booUse/me_' + DAY].n === 1 && db.d['booUse/me_' + DAY].inTok === 10 && eq([db.d[VP].hear, db.d[VP].speak, db.d[VP].sec, db.d[VP].chars], [1, 1, 3, 29]) && done.left === B.DAILY_MAX - 1, db.d[VP]);
  c('打った相づちを Claude に伝える（決まりと役の文は変えない）', /うーん。/.test(d.log.claude[0].system.slice(-1)[0].text) && eq(d.log.claude[0].system.slice(0, 2), C.systemFor({ name: '架空', prompt: 'x' }, '', '見本').slice(0, 2)));
  c('かかった時間がわかる', ['read', 'hear', 'first', 'voice', 'think', 'all'].every((k) => typeof done.ms[k] === 'number'), done.ms);

  c('声の時は、最初のひとことを短くと頼む', /最初の一文は10字くらい/.test(d.log.claude[0].system.slice(-1)[0].text));
  // 頭の種類
  const br = async (uid, brain) => { const x = mkdeps(); await go(mk({ 'users/mgr': { name: '見本2', status: 'active' }, 'booAccess/mgr': { mgr: true } }), uid, { cid: 'c1', text: 'あ', brain }, x); const p = x.log.claude[0]; return [p.model, p.speed, p.thinking && p.thinking.type]; };
  c('運ぶ人は頭を選べる', eq(await br('mgr', 'fast'), [C.MODEL, 'fast', undefined]) && eq(await br('mgr', 'light'), ['claude-haiku-5-5', undefined, 'disabled']) && eq(await br('mgr'), [C.MODEL, undefined, undefined]) && eq(await br('mgr', 'constructor'), [C.MODEL, undefined, undefined]));
  c('会員が指定しても、いつもの頭のまま', eq(await br('me', 'fast'), [C.MODEL, undefined, undefined]));

  // 文字の1往復
  db = mk(); d = mkdeps(); ev = await go(db, 'me', { cid: 'c1', text: ' こんにちは ', nod: 1 }, d);
  c('文字だけなら、声を作らず数えない', d.log.say.length === 0 && d.log.hear === 0 && !db.d[VP] && !ev.some((x) => x.k === 'heard') && db.d['booThreads/me_c1'].msgs[0].t === 'こんにちは' && !/相づち/.test(JSON.stringify(d.log.claude[0].system.slice(-1))));
  db = mk({ 'booThreads/me_c1': { uid: 'me', cid: 'c1', n: 5, at: 1, msgs: [] } }); ev = await go(db, 'me', { cid: 'c1', text: 'あ' }, mkdeps());
  c('覚え書きは後回しの印だけ', ev[ev.length - 1].memoDue === true && !db.d['booMemo/me']);

  // 断る・上限（お金のかかる前に）
  const no = async (over, uid, data) => { const x = mkdeps(), r = await code(go(mk(over), uid, data, x)); return [r, x.log.hear + x.log.claude.length + x.log.say.length]; };
  const A = { cid: 'c1', audio: wav(1), voice: true };
  c('使える人でなければ断る', eq(await no({}, 'none', A), ['permission-denied', 0]));
  c('退会した人は断る', eq(await no({ 'users/me': { status: 'disabled' } }, 'me', A), ['permission-denied', 0]));
  c('準備中のキャラは会員に使わせない', eq(await no({}, 'me', { cid: 'c9', text: 'あ' }), ['not-found', 0]));
  c('1日の上限', eq(await no({ ['booUse/me_' + DAY]: { n: B.DAILY_MAX } }, 'me', A), ['resource-exhausted', 0]));
  c('声の上限（録音）', eq(await no({ [VP]: { hear: B.VOICE_MAX } }, 'me', A), ['resource-exhausted', 0]));
  c('おかしい中身', eq(await no({}, 'me', { cid: 'c1', audio: 'x' }), ['invalid-argument', 0]) && eq(await no({}, 'me', { cid: '../x', text: 'あ' }), ['invalid-argument', 0]) && eq(await no({}, 'me', { cid: 'c1' }), ['invalid-argument', 0]) && eq(await no({}, 'me', { cid: 'c1', text: 'あ'.repeat(1001) }), ['invalid-argument', 0]));
  d = mkdeps(); ev = await go(mk({ [VP]: { speak: B.VOICE_MAX } }), 'me', { cid: 'c1', text: 'あ', voice: true }, d);
  c('読み上げの上限に来たら、文字だけ返して知らせる', d.log.say.length === 0 && /今日の声はここまで/.test(ev[ev.length - 1].voiceErr));
  db = mk(); d = mkdeps(); d.voice.hear = async () => '';
  c('聞き取れない時は Claude を呼ばず、会話の回数も減らない', (await code(go(db, 'me', A, d))) === 'failed-precondition' && d.log.claude.length === 0 && !db.d['booUse/me_' + DAY] && db.d[VP].hear === 1);

  // うまくいかない時
  d = mkdeps(); d.voice.engines.google = async () => { throw new Error('test'); }; ev = await go(mk(), 'me', A, d);
  c('声が作れなくても、返事は文字で届く', ev[ev.length - 1].reply === TXT.join('') && ev[ev.length - 1].voiceErr === '声を出せませんでした' && ev.filter((x) => x.k === 'a').every((x) => x.a === null));
  d = mkdeps(); d.claude = async (p, on) => { on('とちゅうまで。それで'); return { stop_reason: 'refusal', content: [{ type: 'text', text: 'とちゅうまで。それで' }] }; }; db = mk(); ev = await go(db, 'me', { cid: 'c1', text: 'あ', voice: true }, d);
  c('途中で断られたら、決まった返事を足し、途中の分は残さない', ev[ev.length - 1].reply === C.REFUSED && db.d['booThreads/me_c1'].msgs[1].t === C.REFUSED && d.log.say.some((x) => /答えられません/.test(x.text)));
  db = mk(); d = mkdeps(); d.claude = async () => { throw new Error('down'); };
  c('Claude が落ちたら投げ、会話は残さない', /throw:down/.test(await code(go(db, 'me', { cid: 'c1', text: 'あ' }, d))) && !db.d['booThreads/me_c1']);

  // 起こしておく
  db = mk(); d = mkdeps();
  c('起こすだけなら、声も Claude も呼ばない', eq(await B.warm(db, 'me', { cid: 'c1' }, d), { k: 'warm' }) && d.log.say.length === 0);
  const w = await B.warm(db, 'me', { cid: 'c1', nods: true }, d);
  c('相づちの声をキャラの声で返し、数える', w.nods.length === B.NODS.length && d.log.say.every((x) => x.voice === 'Puck') && db.d[VP].speak === 1 && d.log.claude.length === 0);
  c('起こすのも使える人だけ', (await code(B.warm(db, 'none', { cid: 'c1', nods: true }, d))) === 'permission-denied');
  console.log(fails ? 'NG ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + e.stack); process.exit(1); });

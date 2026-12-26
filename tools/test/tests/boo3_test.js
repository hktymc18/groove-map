// 2026-12：💬 マイブーの声（functions/boo-voice.js と boo.js の hear・speak・sample・memo）。にせのデータベース・にせの声。お金はかからない
const path = require('path');
const V = require(path.join(__dirname, '../../../functions/boo-voice.js'));
const B = require(path.join(__dirname, '../../../functions/boo.js'));
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + JSON.stringify(info))); if (!ok) fails++; };
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.boo ? e.code : 'throw:' + e.message; } };
function mkdb(d) { return { d, doc: (p) => ({ get: async () => ({ exists: d[p] !== undefined, data: () => JSON.parse(JSON.stringify(d[p])) }), set: async (v) => { d[p] = JSON.parse(JSON.stringify(v)); } }) }; }
const wav = (sec) => { const n = Math.floor(sec * 32000), b = Buffer.alloc(44 + n); b.write('RIFF', 0); b.write('WAVEfmt ', 8); return b.toString('base64'); };
const NOW = Date.UTC(2026, 11, 26, 3), DAY = '20261226';
const base = () => mkdb({
  'users/me': { name: '見本', status: 'active' }, 'booAccess/me': { mgr: false }, 'users/mgr': { name: '見本2', status: 'active' }, 'booAccess/mgr': { mgr: true },
  'users/none': { name: '見本3', status: 'active' },
  'booChars/c1': { name: '架空', role: 'partner', prompt: 'x', pub: true, voice: 'google:Puck' },
  'booThreads/me_c1': { uid: 'me', cid: 'c1', n: 5, at: 1, msgs: [{ r: 'u', t: 'やあ' }, { r: 'a', t: 'こんにちは、はじめまして。今日は何の話ですか？' }] }
});
const deps = (o) => { const log = { hear: 0, say: [], claude: 0 }; return Object.assign({ log, now: NOW, claude: async () => { log.claude++; return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'はい。' }], usage: {} }; },
  voice: { hear: async () => { log.hear++; return ' 聞き取った言葉 '; }, engines: { google: async (x) => { log.say.push(x); return 'mp3:' + x.text; } } } }, o); };
(async () => {
  // 文の分け方
  c('文ごとに分ける', JSON.stringify(V.sentences('今日は何の話ですか？友だちに聞いて来ました。')) === JSON.stringify(['今日は何の話ですか？', '友だちに聞いて来ました。']));
  c('短すぎる文は次とくっつける', JSON.stringify(V.sentences('うーん。そうなんですね、乾燥が気になります。')) === JSON.stringify(['うーん。そうなんですね、乾燥が気になります。']));
  c('絵文字・記号・（笑）を読まない', V.sentences('**いいですね**😊（笑）').join('') === 'いいですね', V.sentences('**いいですね**😊（笑）'));
  c('記号だけなら声にしない', V.sentences('…！？').length === 0);
  c('句点が無くても全部読む', V.sentences('それは気になりますね').join('') === 'それは気になりますね');
  c('長い返事は ' + V.SAY_MAX + ' 字まで・同時は8つまで', (() => { const s = V.sentences('これは長い架空の文です。'.repeat(200)); return s.length <= 8 && s.join('').length <= V.SAY_MAX; })());
  c('声の指定が無い・知らない時は役の声', V.voiceFor({ role: 'coach' }) === V.ROLE_VOICE.coach && V.voiceFor({ role: 'guide', voice: 'x:y' }) === V.ROLE_VOICE.guide && V.voiceFor({ voice: 'constructor' }) === V.ROLE_VOICE.partner);
  // 録音の確かめ
  c('WAV の長さがわかる', Math.abs(V.wavSec(wav(3)) - 3) < 0.01);
  c('長すぎる・WAV でない・文字でない録音は断る', V.wavSec(wav(70)) === null && V.wavSec('A'.repeat(500)) === null && V.wavSec({}) === null);
  c('画面の上限55秒は通る', V.wavSec(wav(55)) !== null);

  // hear
  let db = base(), d = deps();
  c('録音が文字になる', (await B.handle(db, 'me', { op: 'hear', cid: 'c1', audio: wav(2.4) }, d)).text === '聞き取った言葉');
  c('使った秒と回数を数える', db.d['booUse/me_' + DAY + '_v'].hear === 1 && db.d['booUse/me_' + DAY + '_v'].sec === 3);
  c('録音を保存しない', !/UklG/.test(JSON.stringify(db.d)));
  c('おかしい録音は数えず、呼ばない', (await code(B.handle(db, 'me', { op: 'hear', cid: 'c1', audio: 'x' }, d))) === 'invalid-argument' && d.log.hear === 1);
  c('聞き取れない時', (await code(B.handle(db, 'me', { op: 'hear', cid: 'c1', audio: wav(1) }, deps({ voice: { hear: async () => '' } })))) === 'failed-precondition');
  c('使える人でなければ断る', (await code(B.handle(db, 'none', { op: 'hear', cid: 'c1', audio: wav(1) }, d))) === 'permission-denied' && d.log.hear === 1);
  db.d['booUse/me_' + DAY + '_v'].hear = B.VOICE_MAX;
  c('声の上限', (await code(B.handle(db, 'me', { op: 'hear', cid: 'c1', audio: wav(1) }, d))) === 'resource-exhausted' && d.log.hear === 1);

  // speak
  db = base(); d = deps();
  const s = await B.handle(db, 'me', { op: 'speak', cid: 'c1', text: '勝手な文' }, d);
  c('最後の返事を、文の順に、キャラの声で', JSON.stringify(s.audio) === JSON.stringify(['mp3:こんにちは、はじめまして。', 'mp3:今日は何の話ですか？']) && d.log.say.every((x) => x.voice === 'Puck'), s);
  c('画面から渡された文は声にしない', !/勝手/.test(JSON.stringify(d.log.say)));
  c('声にした文字数を数える', db.d['booUse/me_' + DAY + '_v'].speak === 1 && db.d['booUse/me_' + DAY + '_v'].chars === 23, db.d['booUse/me_' + DAY + '_v']);
  c('会話の回数（60回）は減らない', db.d['booUse/me_' + DAY] === undefined);
  c('ほかの会社の声に差し替えられる', (await V.say({ engines: { other: async (x) => x.voice }, voice: 'other:v1', text: '架空の文です。' })).audio[0] === 'v1');
  // sample
  c('試し聞きは運ぶ人だけ', (await code(B.handle(db, 'me', { op: 'sample', voice: 'google:Kore' }, d))) === 'permission-denied');
  c('試し聞き', (await B.handle(db, 'mgr', { op: 'sample', voice: 'google:Kore' }, d)).audio.length > 0 && d.log.say.slice(-1)[0].voice === 'Kore');

  // 台本モード
  const P = '決まり\n1 これは決まりの番号\n【セリフ】\n1 どうも、架空です。二人で話します。\n２　なんでやねん！\n\n3. **おわり**です。\nメモ';
  c('【セリフ】の後の番号つきの行だけ取り出す', JSON.stringify(V.scriptLines(P)) === JSON.stringify(['どうも、架空です。二人で話します。', 'なんでやねん！', '**おわり**です。']), V.scriptLines(P));
  db = base(); d = deps(); db.d['booChars/s1'] = { name: '架空の相方', role: 'partner', prompt: P, pub: true };
  const sc = await B.handle(db, 'mgr', { op: 'script', cid: 's1' }, d);
  c('全部のセリフが、分けずに順番どおり声になる', JSON.stringify(sc.lines.map((l) => l.audio)) === JSON.stringify(['mp3:どうも、架空です。二人で話します。', 'mp3:なんでやねん！', 'mp3:おわりです。']), sc);
  c('会話の回数は減らず、Claude も呼ばない', d.log.claude === 0 && !db.d['booUse/mgr_' + DAY] && db.d['booUse/mgr_' + DAY + '_v'].speak === 1);
  c('台本モードは運ぶ人だけ', (await code(B.handle(db, 'me', { op: 'script', cid: 's1' }, d))) === 'permission-denied');
  c('セリフが無ければ断る', (await code(B.handle(db, 'mgr', { op: 'script', cid: 'c1' }, d))) === 'failed-precondition');

  // 覚え書きの後回し
  db = base(); d = deps();
  const t = await B.handle(db, 'me', { op: 'talk', cid: 'c1', text: '6回目', later: true }, d);
  c('later なら覚え書きを待たずに返す', t.memoDue === true && d.log.claude === 1 && !db.d['booMemo/me']);
  await B.handle(db, 'me', { op: 'memo', cid: 'c1' }, d);
  c('続けて memo で書く', d.log.claude === 2 && db.d['booMemo/me'].text === 'はい。');
  await B.handle(db, 'me', { op: 'memo', cid: 'c1' }, d);
  c('もう書いてあれば Claude を呼ばない', d.log.claude === 2);

  // Google への送り方
  const calls = []; let bad = false;
  const g = V.google({ project: 'demo', token: async () => 'tok', fetch: async (url, o) => { calls.push({ url, o, body: JSON.parse(o.body) }); return bad ? { ok: false, status: 403, json: async () => ({ error: { message: 'denied' } }) } : { ok: true, json: async () => (/synth/.test(url) ? { audioContent: 'AAA' } : { results: [{ alternatives: [{ transcript: 'こん' }] }, {}, { alternatives: [{ transcript: 'にちは' }] }] }) }; } });
  c('文字起こしの結果をつなぐ', (await g.hear('WAV')) === 'こんにちは' && /projects\/demo\/locations\/global\/recognizers\/_:recognize$/.test(calls[0].url) && calls[0].body.content === 'WAV' && calls[0].o.headers.authorization === 'Bearer tok');
  c('読み上げの声の名前', (await g.say({ voice: 'Kore', text: 'あ' })) === 'AAA' && calls[1].body.voice.name === 'ja-JP-Chirp3-HD-Kore');
  bad = true; c('失敗は理由つきで投げる', /google 403 denied/.test(await code(g.hear('W'))));
  console.log(fails ? 'NG ' + fails : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL: 例外 ' + e.stack); process.exit(1); });

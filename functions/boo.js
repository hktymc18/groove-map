/* 💬 マイブー（/myboo/）の NAVIGATOR の入口 — だれが使えるか・何回まで・どこに残すか
 * ・頭（Claude と話す・覚える・振り返る）は functions/boo-core.js。ここは NAVIGATOR のデータを読む・書くだけ
 * ・入口は functions/index.js の booTalk（呼び出し型。Firebase のログインで本人を確かめる）
 * ・使える人＝オーナー、または booAccess/{uid} がある人。退会（users.status=='disabled'）・名簿で無効の人は使えない（pod と同じ）
 * ・キャラ＝booChars/{cid}（name・role・prompt・rubric・pub）。設定文はリポジトリに書かない（公開のため）。管理画面から入れる
 * ・会話＝booThreads/{uid}_{cid}（最近の KEEP 件だけ。1回の返事で読むのは1文書）
 * ・覚え書き＝booMemo/{uid}（その人について、数百字だけ）。MEMO_EVERY 回話すごと・振り返りのたびに書き直す
 * ・使った量＝booUse/{uid}_{日付}（1日 DAILY_MAX 回まで。費用を守るため）
 * ・振り返り＝booReviews/{uid}_{時刻}（良かった所・直す所・次の練習）
 * ・参考の資料と道具（boo-core の knowledge・tools）は extras() で渡す。今は空。あとで馬越さんのノートや MAP を読む道具をここに足す
 * ・声＝録音を文字にする（hear）・最後の返事を声にする（speak）。録音も声も残さない。回数は booUse/{uid}_{日付}_v（1日 VOICE_MAX 回ずつ）
 *   deps.voice = { hear: async (wav) => 文字, engines: { google: async ({voice,text}) => mp3 } }
 * くわしくは docs/myboo.md
 */
'use strict';

const core = require('./boo-core');
const voice = require('./boo-voice');

const OWNERS = ['j2DPDAccCygHmR9i5K3bTvHnH0V2', 'E4WT7EHai5c6WANUgASz42Euu1y1']; // firestore.rules の isOwnerUid と同じ
const MODEL = core.MODEL;
const DAILY_MAX = 60;     // 1人1日に話せる回数（振り返りも1回）
const TEXT_MAX = 1000;    // 1回に送れる文字数
const KEEP = 40;          // 会話の記録に残す発言の数
const SEND = core.SEND;
const MEMO_EVERY = 6;     // 何回話したら覚え書きを書き直すか
const MEMO_MAX = core.MEMO_MAX;
const VOICE_MAX = 80;     // 1人1日に声を使える回数（聞く・話す それぞれ。言い直しの分だけ DAILY_MAX より多い）
const REVIEW_MIN = 2;     // 振り返りに要る、本人の発言の数
const ROLES = ['partner', 'coach', 'guide']; // 相手役・指導役・案内役

// 呼び出し側（index.js）が HttpsError に直す印つきのエラー
function fail(code, message) { const e = new Error(message); e.boo = true; e.code = code; return e; }

function jstDay(now) { return new Date(now + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, ''); }

async function read(db, p) {
  const s = await db.doc(p).get();
  return s.exists ? (s.data() || {}) : null;
}

// 使える人か（firestore.rules の booOk と同じ考え方）。{ mgr } を返す。使えなければ投げる
async function access(db, uid) {
  const owner = OWNERS.indexOf(uid) >= 0;
  const prof = await read(db, 'users/' + uid);
  if (!prof) throw fail('permission-denied', 'NAVIGATOR のアカウントが見つかりません');
  if (prof.status === 'disabled') throw fail('permission-denied', 'このアカウントは使えません');
  if (!owner && prof.role !== 'admin' && typeof prof.ckNo === 'string' && prof.ckNo) {
    const m = await read(db, 'checkinMembers/' + prof.ckNo);
    if (m && m.active === false) throw fail('permission-denied', 'このアカウントは使えません');
  }
  const acc = owner ? null : await read(db, 'booAccess/' + uid);
  if (!owner && !acc) throw fail('permission-denied', 'マイブーを使える人に入っていません');
  return { owner, mgr: owner || !!(acc && acc.mgr), name: String(prof.name || '') };
}

async function character(db, cid, a) {
  if (typeof cid !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(cid)) throw fail('invalid-argument', 'キャラの指定がおかしいです');
  const ch = await read(db, 'booChars/' + cid);
  if (!ch || (!ch.pub && !a.mgr)) throw fail('not-found', 'そのキャラは見つかりません');
  return ch;
}

// 使った量を数える。上限を超えていたら投げる（数えるのは返事が返ってから）
async function usageLeft(db, uid, now) {
  const u = await read(db, 'booUse/' + uid + '_' + jstDay(now));
  const n = u ? (u.n || 0) : 0;
  if (n >= DAILY_MAX) throw fail('resource-exhausted', '今日はここまでです（1日' + DAILY_MAX + '回まで）。また明日話しましょう');
  return { u, n };
}
async function countUse(db, uid, now, prev, us) {
  us = us || {};
  const p = prev || {};
  await db.doc('booUse/' + uid + '_' + jstDay(now)).set({
    uid, day: jstDay(now), n: (p.n || 0) + 1,
    inTok: (p.inTok || 0) + (us.input_tokens || 0) + (us.cache_read_input_tokens || 0) + (us.cache_creation_input_tokens || 0),
    outTok: (p.outTok || 0) + (us.output_tokens || 0),
    at: now
  });
}

// 参考の資料と道具（boo-core の knowledge・tools）。今は空。
// あとで：馬越さんのノート（非公開の場所から関数だけが読む）、MAP を読む道具（その人が NAVIGATOR で見てよい範囲だけ返す）をここに足す
// テストや試しには deps.extras で差し替えられる
async function extras(db, uid, a, ch, deps) {
  if (deps && typeof deps.extras === 'function') return (await deps.extras({ db, uid, access: a, character: ch })) || {};
  return {};
}

async function saveMemo(db, uid, deps, memo, history, ch) {
  const r = await core.rewriteMemo({ claude: deps.claude, memo: memo && memo.text, history, character: ch });
  if (!r.text) return null;
  await db.doc('booMemo/' + uid).set({ uid, text: r.text, at: deps.now });
  return r.text;
}

async function talk(db, uid, a, ch, cid, data, deps) {
  const text = typeof data.text === 'string' ? data.text.trim() : '';
  if (!text) throw fail('invalid-argument', '話しかける言葉を入れてください');
  if (text.length > TEXT_MAX) throw fail('invalid-argument', '長すぎます（' + TEXT_MAX + '字まで）');
  const use = await usageLeft(db, uid, deps.now);
  const tid = uid + '_' + cid;
  const th = (await read(db, 'booThreads/' + tid)) || { msgs: [], n: 0 };
  const memo = await read(db, 'booMemo/' + uid);
  const ex = await extras(db, uid, a, ch, deps);
  const r = await core.reply({
    claude: deps.claude, character: ch, memo: memo && memo.text, name: a.name,
    history: th.msgs, text, knowledge: ex.knowledge, tools: ex.tools
  });
  const msgs = (th.msgs || []).concat([{ r: 'u', t: text, at: deps.now }, { r: 'a', t: r.reply, at: deps.now }]).slice(-KEEP);
  const n = (th.n || 0) + 1;
  await db.doc('booThreads/' + tid).set({ uid, cid, msgs, n, at: deps.now });
  await countUse(db, uid, deps.now, use.u, r.usage);
  let memoText = memo ? memo.text : null;
  // 画面が later を付けた時は、覚え書きを後回しにして先に返事を返す（画面が続けて op:'memo' を呼ぶ）
  const due = n % MEMO_EVERY === 0;
  if (due && data.later !== true) {
    try { memoText = (await saveMemo(db, uid, deps, memo, msgs, ch)) || memoText; } catch (e) { console.log('boo memo error ' + e); }
  }
  const out = { reply: r.reply, left: DAILY_MAX - use.n - 1, memo: memoText || '' };
  if (due && data.later === true) out.memoDue = true;
  return out;
}

// 後回しにした覚え書きを書く。決まった回数の時に1回だけ（もう書いてあれば何もしない）
async function memoLater(db, uid, ch, cid, deps) {
  const th = await read(db, 'booThreads/' + uid + '_' + cid);
  const memo = await read(db, 'booMemo/' + uid);
  if (!th || !th.n || th.n % MEMO_EVERY !== 0 || (memo && memo.at >= th.at)) return { memo: (memo && memo.text) || '' };
  return { memo: (await saveMemo(db, uid, deps, memo, th.msgs, ch)) || (memo && memo.text) || '' };
}

// 声の回数を先に数える（失敗しても費用がかかることがあるため）
async function countVoice(db, uid, now, kind, add) {
  const p = 'booUse/' + uid + '_' + jstDay(now) + '_v';
  const u = (await read(db, p)) || {};
  if ((u[kind] || 0) >= VOICE_MAX) throw fail('resource-exhausted', '今日の声はここまでです（1日' + VOICE_MAX + '回まで）。文字では続けられます');
  const d = { uid, day: jstDay(now), hear: u.hear || 0, speak: u.speak || 0, sec: u.sec || 0, chars: u.chars || 0, at: now };
  d[kind] += 1; d.sec += add.sec || 0; d.chars += add.chars || 0;
  await db.doc(p).set(d);
}

async function hear(db, uid, data, deps) {
  const sec = voice.wavSec(data.audio);
  if (sec == null) throw fail('invalid-argument', '録音を読めませんでした（' + voice.REC_MAX_SEC + '秒まで）');
  await countVoice(db, uid, deps.now, 'hear', { sec: Math.max(1, Math.ceil(sec)) });
  const text = String(await deps.voice.hear(data.audio) || '').trim().slice(0, TEXT_MAX);
  if (!text) throw fail('failed-precondition', '聞き取れませんでした。もう一度、少し近くで話してみてください');
  return { text };
}

async function sayIt(db, uid, v, text, deps) {
  const chars = voice.sentences(text).join('').length;
  if (!chars) return { audio: [] };
  await countVoice(db, uid, deps.now, 'speak', { chars });
  return { audio: (await voice.say({ engines: deps.voice.engines, voice: v, text })).audio };
}
// 声にするのは、そのキャラの最後の返事だけ（好きな文を声にする道具として使えないように、文は受け取らない）
async function speak(db, uid, ch, cid, deps) {
  const th = await read(db, 'booThreads/' + uid + '_' + cid);
  const last = th && (th.msgs || []).filter((m) => m.r === 'a').pop();
  if (!last) throw fail('failed-precondition', 'まだ返事がありません');
  return sayIt(db, uid, voice.voiceFor(ch), last.t, deps);
}
const SAMPLE = 'こんにちは。今日は、少しだけお話を聞きに来ました。よろしくお願いします。';
async function sample(db, uid, a, data, deps) {
  if (!a.mgr) throw fail('permission-denied', '試し聞きは運ぶ人だけができます');
  return sayIt(db, uid, voice.voiceFor({ voice: data.voice, role: data.role }), SAMPLE, deps);
}

async function review(db, uid, a, ch, cid, deps) {
  const th = await read(db, 'booThreads/' + uid + '_' + cid);
  const mine = th ? (th.msgs || []).filter((m) => m.r === 'u').length : 0;
  if (mine < REVIEW_MIN) throw fail('failed-precondition', '振り返りの前に、もう少し話してください');
  const use = await usageLeft(db, uid, deps.now);
  const r = await core.review({ claude: deps.claude, character: ch, history: th.msgs });
  if (!r.result) throw fail('unavailable', 'うまく振り返りができませんでした。少し待ってからもう一度押してください');
  const out = r.result;
  await db.doc('booReviews/' + uid + '_' + deps.now).set(Object.assign({ uid, cid, at: deps.now }, out));
  await countUse(db, uid, deps.now, use.u, r.usage);
  try { await saveMemo(db, uid, deps, await read(db, 'booMemo/' + uid), th.msgs.concat([{ r: 'a', t: '【振り返り】' + out.summary + ' 次の練習：' + out.next.join('・') }]), ch); } catch (e) { console.log('boo memo error ' + e); }
  return Object.assign({ left: DAILY_MAX - use.n - 1 }, out);
}

// 台本モード：キャラの設定文の【セリフ】を全部、先に声にして返す（画面が覚えておき、押した瞬間に流す）
async function script(db, uid, a, ch, deps) {
  if (!a.mgr) throw fail('permission-denied', '台本モードは運ぶ人だけが使えます');
  const lines = voice.scriptLines(ch.prompt);
  const chars = lines.join('').length;
  if (!lines.length) throw fail('failed-precondition', '設定文に【セリフ】と、番号つきのセリフを書いてください');
  if (chars > voice.LINES_CHARS) throw fail('failed-precondition', 'セリフが長すぎます（全部で' + voice.LINES_CHARS + '字まで）');
  await countVoice(db, uid, deps.now, 'speak', { chars });
  return { lines: await voice.sayLines({ engines: deps.voice.engines, voice: voice.voiceFor(ch), lines }) };
}

// 入口。data = { op: 'talk' | 'review' | 'memo' | 'hear' | 'speak' | 'sample' | 'script', cid, text, audio, voice }。deps = { claude: async (params) => 返事, now: ミリ秒, extras?: 試し用 }
async function handle(db, uid, data, deps) {
  data = data || {};
  const a = await access(db, uid);
  if (data.op === 'sample') return sample(db, uid, a, data, deps);
  const cid = data.cid;
  const ch = await character(db, cid, a);
  const op = data.op || 'talk';
  if (op === 'talk') return talk(db, uid, a, ch, cid, data, deps);
  if (op === 'review') return review(db, uid, a, ch, cid, deps);
  if (op === 'memo') return memoLater(db, uid, ch, cid, deps);
  if (op === 'hear') return hear(db, uid, data, deps);
  if (op === 'speak') return speak(db, uid, ch, cid, deps);
  if (op === 'script') return script(db, uid, a, ch, deps);
  throw fail('invalid-argument', 'わからない操作です');
}

module.exports = { handle, OWNERS, MODEL, DAILY_MAX, VOICE_MAX, TEXT_MAX, KEEP, SEND, MEMO_EVERY, MEMO_MAX, ROLES, BASE_RULES: core.BASE_RULES, jstDay };

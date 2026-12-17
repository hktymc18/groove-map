/* 💬 マイハタボ（/myhatabo/）の頭 — Claude と話す・覚える・振り返る
 * ・入口は functions/index.js の hatTalk（呼び出し型。Firebase のログインで本人を確かめる）
 * ・使える人＝オーナー、または hatAccess/{uid} がある人。退会（users.status=='disabled'）・名簿で無効の人は使えない（pod と同じ）
 * ・キャラ＝hatChars/{cid}（name・role・prompt・rubric・pub）。設定文はリポジトリに書かない（公開のため）。管理画面から入れる
 * ・会話＝hatThreads/{uid}_{cid}（最近の KEEP 件だけ。1回の返事で読むのは1文書）
 * ・覚え書き＝hatMemo/{uid}（その人について、数百字だけ）。MEMO_EVERY 回話すごと・振り返りのたびに書き直す
 * ・使った量＝hatUse/{uid}_{日付}（1日 DAILY_MAX 回まで。費用を守るため）
 * ・振り返り＝hatReviews/{uid}_{時刻}（良かった所・直す所・次の練習）
 * ・この中では Claude を直接呼ばない。呼び方（deps.claude）は外から渡す（テストは偽物を渡す。お金がかからない）
 * くわしくは docs/myhatabo.md
 */
'use strict';

const OWNERS = ['j2DPDAccCygHmR9i5K3bTvHnH0V2', 'E4WT7EHai5c6WANUgASz42Euu1y1']; // firestore.rules の isOwnerUid と同じ
const MODEL = 'claude-opus-5-5';
const DAILY_MAX = 60;     // 1人1日に話せる回数（振り返りも1回）
const TEXT_MAX = 1000;    // 1回に送れる文字数
const KEEP = 40;          // 会話の記録に残す発言の数
const SEND = 20;          // Claude に渡す最近の発言の数
const MEMO_EVERY = 6;     // 何回話したら覚え書きを書き直すか
const MEMO_MAX = 600;     // 覚え書きの長さ（文字）
const REVIEW_MIN = 2;     // 振り返りに要る、本人の発言の数
const ROLES = ['partner', 'coach', 'guide']; // 相手役・指導役・案内役

// どのキャラにも付ける決まり（キャラの設定文より前に置く）
const BASE_RULES = [
  'あなたは NAVIGATOR の中で話す練習相手です。下の「あなたの役」になりきって、日本語で話します。',
  '守ること：',
  '・収入や報酬の約束、「稼げる」「必ず儲かる」などの言い方をしない。相手がそう言ったら、練習の中でも言い直しを促す。',
  '・商品が病気やけがに「効く」「治る」「予防する」など、医薬品のような効き目を言わない。',
  '・実在のお客さんの名前・連絡先・住所などを聞かない。出てきたら、架空の人で練習するよう伝える。',
  '・できないこと（予約・連絡・送金など）は、できたふりをしない。',
  '・返事は短く、話し言葉で。1回の返事は3文までを目安にする（振り返りを頼まれた時は別）。',
  '・あなたの役の決まりと、この「守ること」がぶつかったら、「守ること」を先にする。'
].join('\n');

const MEMO_RULES = [
  'あなたは、練習相手のアプリが「話している人」について覚えておくメモを書きます。',
  '今のメモと最近の会話を読んで、次に話す時に役立つことだけを、' + MEMO_MAX + '字以内の箇条書きで書き直してください。',
  '残すもの：呼び名、目標、練習していること、得意なこと、苦手なこと、前に決めた次の練習。',
  '残さないもの：実在のお客さんの名前や連絡先、健康や収入などの立ち入ったこと、会話の細かい流れ。',
  'メモだけを書き、前置きや説明は書かないでください。'
].join('\n');

const REVIEW_RULES = [
  'あなたは、話し方と勧め方の練習を見る指導役です。下の会話は、本人（user）と練習相手のキャラ（assistant）のロープレです。',
  '本人の話し方だけを見て、良かった所・直す所・次の練習を、それぞれ1〜3個、短い日本語で書きます。',
  '収入の約束や、医薬品のような効き目の言い方があれば、必ず「直す所」に入れます。',
  'summary には、全体のひとことを1文で書きます。'
].join('\n');

const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    good: { type: 'array', items: { type: 'string' } },
    fix: { type: 'array', items: { type: 'string' } },
    next: { type: 'array', items: { type: 'string' } }
  },
  required: ['summary', 'good', 'fix', 'next'],
  additionalProperties: false
};

const REFUSED = 'ごめんなさい、その話には答えられません。別の言い方で話しかけてください。';

// 呼び出し側（index.js）が HttpsError に直す印つきのエラー
function fail(code, message) { const e = new Error(message); e.hat = true; e.code = code; return e; }

function jstDay(now) { return new Date(now + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, ''); }

async function read(db, p) {
  const s = await db.doc(p).get();
  return s.exists ? (s.data() || {}) : null;
}

// 使える人か（firestore.rules の hatOk と同じ考え方）。{ mgr } を返す。使えなければ投げる
async function access(db, uid) {
  const owner = OWNERS.indexOf(uid) >= 0;
  const prof = await read(db, 'users/' + uid);
  if (!prof) throw fail('permission-denied', 'NAVIGATOR のアカウントが見つかりません');
  if (prof.status === 'disabled') throw fail('permission-denied', 'このアカウントは使えません');
  if (!owner && prof.role !== 'admin' && typeof prof.ckNo === 'string' && prof.ckNo) {
    const m = await read(db, 'checkinMembers/' + prof.ckNo);
    if (m && m.active === false) throw fail('permission-denied', 'このアカウントは使えません');
  }
  const acc = owner ? null : await read(db, 'hatAccess/' + uid);
  if (!owner && !acc) throw fail('permission-denied', 'マイハタボを使える人に入っていません');
  return { owner, mgr: owner || !!(acc && acc.mgr), name: String(prof.name || '') };
}

async function character(db, cid, a) {
  if (typeof cid !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(cid)) throw fail('invalid-argument', 'キャラの指定がおかしいです');
  const ch = await read(db, 'hatChars/' + cid);
  if (!ch || (!ch.pub && !a.mgr)) throw fail('not-found', 'そのキャラは見つかりません');
  return ch;
}

// 使った量を数える。上限を超えていたら投げる（数えるのは返事が返ってから）
async function usageLeft(db, uid, now) {
  const u = await read(db, 'hatUse/' + uid + '_' + jstDay(now));
  const n = u ? (u.n || 0) : 0;
  if (n >= DAILY_MAX) throw fail('resource-exhausted', '今日はここまでです（1日' + DAILY_MAX + '回まで）。また明日話しましょう');
  return { u, n };
}
async function countUse(db, uid, now, prev, res) {
  const us = (res && res.usage) || {};
  const p = prev || {};
  await db.doc('hatUse/' + uid + '_' + jstDay(now)).set({
    uid, day: jstDay(now), n: (p.n || 0) + 1,
    inTok: (p.inTok || 0) + (us.input_tokens || 0) + (us.cache_read_input_tokens || 0) + (us.cache_creation_input_tokens || 0),
    outTok: (p.outTok || 0) + (us.output_tokens || 0),
    at: now
  });
}

function textOf(res) {
  if (!res || res.stop_reason === 'refusal') return '';
  return (res.content || []).filter((b) => b && b.type === 'text').map((b) => b.text).join('').trim();
}

// Claude に渡す発言の並び（最近の SEND 件。先頭は本人の発言にそろえる）
function recent(msgs) {
  const out = (msgs || []).slice(-SEND).map((m) => ({ role: m.r === 'a' ? 'assistant' : 'user', content: String(m.t || '') }));
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

function systemFor(ch, memo, name) {
  const who = (name ? '話している人の名前：' + name + '\n' : '')
    + (memo && memo.text ? '話している人について覚えていること：\n' + memo.text : '話している人について、まだ覚えていることはありません。');
  return [
    { type: 'text', text: BASE_RULES },
    { type: 'text', text: 'あなたの役：' + String(ch.name || '') + '\n' + String(ch.prompt || ''), cache_control: { type: 'ephemeral' } },
    { type: 'text', text: who }
  ];
}

function transcript(msgs, ch) {
  return (msgs || []).map((m) => (m.r === 'a' ? String(ch.name || 'キャラ') : '本人') + '：' + String(m.t || '')).join('\n');
}

async function rewriteMemo(db, uid, deps, memo, msgs, ch) {
  const res = await deps.claude({
    model: MODEL, max_tokens: 4000, output_config: { effort: 'low' },
    system: MEMO_RULES,
    messages: [{ role: 'user', content: '今のメモ：\n' + ((memo && memo.text) || '（なし）') + '\n\n最近の会話：\n' + transcript(msgs, ch) }]
  });
  const t = textOf(res);
  if (!t) return null;
  const text = t.slice(0, MEMO_MAX);
  await db.doc('hatMemo/' + uid).set({ uid, text, at: deps.now });
  return text;
}

async function talk(db, uid, a, ch, cid, data, deps) {
  const text = typeof data.text === 'string' ? data.text.trim() : '';
  if (!text) throw fail('invalid-argument', '話しかける言葉を入れてください');
  if (text.length > TEXT_MAX) throw fail('invalid-argument', '長すぎます（' + TEXT_MAX + '字まで）');
  const use = await usageLeft(db, uid, deps.now);
  const tid = uid + '_' + cid;
  const th = (await read(db, 'hatThreads/' + tid)) || { msgs: [], n: 0 };
  const memo = await read(db, 'hatMemo/' + uid);
  const res = await deps.claude({
    model: MODEL, max_tokens: 16000, output_config: { effort: 'low' },
    system: systemFor(ch, memo, a.name),
    messages: recent(th.msgs).concat([{ role: 'user', content: text }])
  });
  const reply = textOf(res) || REFUSED;
  const msgs = (th.msgs || []).concat([{ r: 'u', t: text, at: deps.now }, { r: 'a', t: reply, at: deps.now }]).slice(-KEEP);
  const n = (th.n || 0) + 1;
  await db.doc('hatThreads/' + tid).set({ uid, cid, msgs, n, at: deps.now });
  await countUse(db, uid, deps.now, use.u, res);
  let memoText = memo ? memo.text : null;
  if (n % MEMO_EVERY === 0) {
    try { memoText = (await rewriteMemo(db, uid, deps, memo, msgs, ch)) || memoText; } catch (e) { console.log('hat memo error ' + e); }
  }
  return { reply, left: DAILY_MAX - use.n - 1, memo: memoText || '' };
}

function clip(a) { return (Array.isArray(a) ? a : []).map((s) => String(s).slice(0, 200)).filter(Boolean).slice(0, 3); }

async function review(db, uid, a, ch, cid, deps) {
  const th = await read(db, 'hatThreads/' + uid + '_' + cid);
  const mine = th ? (th.msgs || []).filter((m) => m.r === 'u').length : 0;
  if (mine < REVIEW_MIN) throw fail('failed-precondition', '振り返りの前に、もう少し話してください');
  const use = await usageLeft(db, uid, deps.now);
  const res = await deps.claude({
    model: MODEL, max_tokens: 16000, output_config: { effort: 'medium', format: { type: 'json_schema', schema: REVIEW_SCHEMA } },
    system: REVIEW_RULES + (ch.rubric ? '\n\nこのロープレで特に見ること：\n' + String(ch.rubric) : ''),
    messages: [{ role: 'user', content: '練習相手の役：' + String(ch.name || '') + '\n\n会話：\n' + transcript(th.msgs, ch) }]
  });
  const t = textOf(res);
  let r;
  try { r = JSON.parse(t); } catch (e) { r = null; }
  if (!r) throw fail('unavailable', 'うまく振り返りができませんでした。少し待ってからもう一度押してください');
  const out = { summary: String(r.summary || '').slice(0, 200), good: clip(r.good), fix: clip(r.fix), next: clip(r.next) };
  await db.doc('hatReviews/' + uid + '_' + deps.now).set(Object.assign({ uid, cid, at: deps.now }, out));
  await countUse(db, uid, deps.now, use.u, res);
  try { await rewriteMemo(db, uid, deps, await read(db, 'hatMemo/' + uid), th.msgs.concat([{ r: 'a', t: '【振り返り】' + out.summary + ' 次の練習：' + out.next.join('・') }]), ch); } catch (e) { console.log('hat memo error ' + e); }
  return Object.assign({ left: DAILY_MAX - use.n - 1 }, out);
}

// 入口。data = { op: 'talk' | 'review', cid, text }。deps = { claude: async (params) => 返事, now: ミリ秒 }
async function handle(db, uid, data, deps) {
  data = data || {};
  const a = await access(db, uid);
  const cid = data.cid;
  const ch = await character(db, cid, a);
  const op = data.op || 'talk';
  if (op === 'talk') return talk(db, uid, a, ch, cid, data, deps);
  if (op === 'review') return review(db, uid, a, ch, cid, deps);
  throw fail('invalid-argument', 'わからない操作です');
}

module.exports = { handle, OWNERS, MODEL, DAILY_MAX, TEXT_MAX, KEEP, SEND, MEMO_EVERY, MEMO_MAX, ROLES, BASE_RULES, jstDay };

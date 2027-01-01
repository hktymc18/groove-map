/* 💬 マイブーの耳と口 — 声を文字にする・文字を声にする（NAVIGATOR を知らない。頭 boo-core.js と同じく、別の入口でも使える）
 * ・声の会社は差し替えられる：VOICES の id は「会社:声の名前」。会社を足す時は engines に { 会社: async ({voice, text}) => mp3(base64) } を足し、VOICES に声を並べる
 * ・今は Google だけ（鍵は要らない。関数のサービスアカウントで呼ぶ）
 * ・録音も声も保存しない・ログに出さない
 * くわしくは docs/myboo.md
 */
'use strict';

const REC_MAX_SEC = 58;          // Google の同期の文字起こしは1分未満向け
const WAV_RATE = 16000;          // 画面が送る形：WAV・16kHz・1ch・16bit
const B64_MAX = Math.ceil((REC_MAX_SEC + 1) * WAV_RATE * 2 / 3) * 4 + 200;
const SAY_MAX = 600;             // 1回の返事で声にする文字数（費用を守るため）
const PART_MAX = 8;              // 同時に声にする数

const VOICES = {
  'google:Aoede': '女性 A', 'google:Kore': '女性 B', 'google:Leda': '女性 C', 'google:Sulafat': '女性 D',
  'google:Charon': '男性 A', 'google:Puck': '男性 B', 'google:Orus': '男性 C', 'google:Algieba': '男性 D'
};
const ROLE_VOICE = { partner: 'google:Aoede', coach: 'google:Charon', guide: 'google:Kore' };
function voiceFor(ch) {
  const v = ch && ch.voice;
  if (typeof v === 'string' && Object.prototype.hasOwnProperty.call(VOICES, v)) return v;
  return ROLE_VOICE[ch && ch.role] || ROLE_VOICE.partner;
}

// 読み上げに向かない記号・絵文字を落とす
function clean(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[（(](笑|苦笑|泣|汗)[）)]/g, '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[*_#`>~|]/g, '')
    .replace(/^[ \t]*[・\-][ \t]*/gm, '')
    .trim();
}
// 文ごとに分ける（同時に声にして、待ち時間を短くするため）。短すぎる文は次とくっつける
function sentences(text) {
  const t = clean(text).slice(0, SAY_MAX);
  const raw = t.match(/[^。！？!?\n]+[。！？!?]*[」』）)]*|[。！？!?]+/g) || [];
  const out = [];
  raw.map((s) => s.trim()).filter((s) => /[\p{L}\p{N}]/u.test(s)).forEach((s) => {
    if (out.length && (out[out.length - 1].length < 8 || out.length >= PART_MAX)) out[out.length - 1] += s;
    else out.push(s);
  });
  return out;
}

// 少しずつ届く文字を、文ができるたびに onPart(文) へ渡す。最初の一文は短くても出し、長い時は「、」で切って出す（早く話し始めるため）。分け方と上限は sentences と同じ
function feeder(onPart) {
  let buf = '', cur = '', n = 0, chars = 0;
  const flush = () => {
    const t = clean(cur).slice(0, Math.max(0, SAY_MAX - chars)); cur = '';
    if (!/[\p{L}\p{N}]/u.test(t)) return;
    n++; chars += t.length; onPart(t);
  };
  // 最初の声だけ：まだ文が終わらなくても、6字を過ぎた「、」まで来たら出す（かっこの中では切らない）
  const comma = () => {
    const all = cur + buf;
    for (let i = all.indexOf('、'); i >= 0 && i < all.length - 1; i = all.indexOf('、', i + 1)) {
      const t = all.slice(0, i + 1), open = (t.match(/[「『（(]/g) || []).length, shut = (t.match(/[」』）)]/g) || []).length;
      if (clean(t).length > 6 && open === shut) { cur = t; buf = all.slice(i + 1); flush(); return; }
    }
  };
  return {
    push(d) {
      buf += d;
      for (;;) {
        const m = buf.match(/^(?:[^。！？!?\n]|(?<=[A-Za-z])[!?])*(?:[。！？\n]|(?<![A-Za-z])[!?])+[」』）)]*(?=[^。！？!?\n」』）)])/);   // 次の字が来て、文が終わったとわかってから。Yahoo! の ! では切らない
        if (!m) { if (!n) comma(); return; }
        buf = buf.slice(m[0].length); cur += m[0];
        const len = clean(cur).length;
        if (n < PART_MAX - 1 && len >= (n ? 8 : 2)) flush();
      }
    },
    end() { cur += buf; buf = ''; flush(); return { parts: n, chars }; }
  };
}

// 台本モード：設定文の「【セリフ】」の後にある「1 こんにちは。」の形の行を、番号の順に取り出す
const LINE_MAX = 40, LINES_CHARS = 3000;
function scriptLines(prompt) {
  const t = String(prompt || ''), i = t.lastIndexOf('【セリフ】');
  if (i < 0) return [];
  const out = [];
  t.slice(i + 5).split(/\r?\n/).forEach((l) => {
    const m = l.match(/^\s*[0-9０-９]{1,2}[\s.．、:：)）]+(\S.*)$/);
    if (m && clean(m[1])) out.push(m[1].trim().slice(0, 200));
  });
  return out.slice(0, LINE_MAX);
}
// セリフを1つずつ声にする（混み合わないよう、同時は6つまで）。1つのセリフは分けずに1つの声にする
async function sayLines({ engines, voice, lines }) {
  const i = voice.indexOf(':'), run = engines[voice.slice(0, i)], out = new Array(lines.length);
  if (!run) throw new Error('声の会社がありません: ' + voice.slice(0, i));
  let k = 0;
  const work = async () => { while (k < lines.length) { const n = k++; out[n] = { t: lines[n], audio: await run({ voice: voice.slice(i + 1), text: clean(lines[n]) }) }; } };
  await Promise.all(Array.from({ length: Math.min(6, lines.length) }, work));
  return out;
}

// 文字 → 声。文の順に並んだ mp3（base64）の配列と、声にした文字数を返す
async function say({ engines, voice, text }) {
  const parts = sentences(text);
  const i = voice.indexOf(':');
  const run = engines[voice.slice(0, i)];
  if (!run) throw new Error('声の会社がありません: ' + voice.slice(0, i));
  const audio = await Promise.all(parts.map((p) => run({ voice: voice.slice(i + 1), text: p })));
  return { audio, chars: parts.join('').length };
}

// 画面から来た録音を確かめる。だめなら null、よければ秒数
function wavSec(b64) {
  if (typeof b64 !== 'string' || b64.length < 100 || b64.length > B64_MAX) return null;
  if (b64.slice(0, 4) !== 'UklG' || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;   // 'RIFF' の頭
  return (b64.length * 3 / 4 - 44) / (WAV_RATE * 2);
}

// Google（文字起こし v2・読み上げ v1）。token：合言葉を返す関数、fetch：差し替え用
function google({ project, token, fetch: f }) {
  const post = async (url, body) => {
    const r = await (f || fetch)(url, {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { authorization: 'Bearer ' + (await token()), 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('google ' + r.status + ' ' + String((j.error && j.error.message) || '').slice(0, 300));
    return j;
  };
  return {
    // 日本語の long は global にある（東京の拠点には日本語のモデルが無い。2026-12 に公式の表で確認）
    hear: async (wav) => {
      const j = await post('https://speech.googleapis.com/v2/projects/' + project + '/locations/global/recognizers/_:recognize', {
        config: { autoDecodingConfig: {}, languageCodes: ['ja-JP'], model: 'long', features: { enableAutomaticPunctuation: true } },
        content: wav
      });
      return (j.results || []).map((x) => (x.alternatives && x.alternatives[0] && x.alternatives[0].transcript) || '').join('').trim();
    },
    say: async ({ voice, text }) => {
      const j = await post('https://texttospeech.googleapis.com/v1/text:synthesize', {
        input: { text }, voice: { languageCode: 'ja-JP', name: 'ja-JP-Chirp3-HD-' + voice }, audioConfig: { audioEncoding: 'MP3' }
      });
      if (!j.audioContent) throw new Error('google tts: 声が空です');
      return j.audioContent;
    }
  };
}

module.exports = { VOICES, ROLE_VOICE, REC_MAX_SEC, SAY_MAX, B64_MAX, voiceFor, clean, sentences, feeder, scriptLines, sayLines, LINES_CHARS, say, wavSec, google };

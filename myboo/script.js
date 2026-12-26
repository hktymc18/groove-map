/* 💬 マイブーの台本（文字の出し入れだけ。画面も通信も知らない）。window.BooScript
 * 台本は、キャラの設定文の「【セリフ】」の後に入れる：
 *   相方：人が言うこと（カンペ。声にはしない。何行でも）
 *   1 マイブーが言うこと（番号つきの行。関数 boo-voice.js の scriptLines と同じ決まりで読む）
 * rows = [{ me, boo }] … me を言った後に boo が流れる。最後の行だけ boo が空でもよい（しめの一言）
 */
(function (root) {
  const MARK = '【セリフ】', LINE_MAX = 40, CHARS = 200, TOTAL = 3000, PROMPT = 8000;
  const sayable = (t) => /[\p{L}\p{N}]/u.test(t || '');
  const one = (t) => String(t || '').replace(/\s*\n\s*/g, ' ').trim();
  const cue = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean).join('\n');

  // 話した順の [誰, 言葉] を、行にまとめる
  function pack(list) {
    const rows = []; let me = [];
    list.forEach((x) => { if (x.boo) { rows.push({ me: me.join('\n'), boo: one(x.t) }); me = []; } else me.push(x.t); });
    if (me.length) rows.push({ me: me.join('\n'), boo: '' });
    return rows;
  }
  // 設定文 → { base: 【セリフ】より前, rows, rest: 台本ではない行 }
  function parse(prompt) {
    const t = String(prompt || ''), i = t.lastIndexOf(MARK);
    if (i < 0) return { base: t.trim(), rows: [], rest: '' };
    const list = [], rest = [];
    t.slice(i + MARK.length).split(/\r?\n/).forEach((l) => {
      const b = l.match(/^\s*[0-9０-９]{1,2}[\s.．、:：)）]+(\S.*)$/), m = l.match(/^\s*相方[:：]\s*(.*)$/);
      if (m) { if (m[1].trim()) list.push({ t: m[1].trim() }); } else if (b && sayable(b[1])) list.push({ boo: true, t: b[1] }); else if (l.trim()) rest.push(l);
    });
    return { base: t.slice(0, i).trim(), rows: pack(list), rest: rest.join('\n') };
  }
  // 空の行を除き、マイブーのセリフが無い行のカンペは次の行につなぐ
  function tidy(rows) {
    const list = [];
    rows.forEach((r) => { if (cue(r.me)) list.push({ t: cue(r.me) }); if (one(r.boo)) list.push({ boo: true, t: one(r.boo) }); });
    return pack(list);
  }
  function build(p, rows) {
    let n = 0; const out = [];
    tidy(rows).forEach((r) => { if (r.me) r.me.split('\n').forEach((x) => out.push('相方：' + x)); if (r.boo) out.push(++n + ' ' + r.boo); });
    return (p.base ? p.base + '\n\n' : '') + MARK + '\n' + out.join('\n') + (p.rest ? '\n' + p.rest : '');
  }
  function check(rows, prompt) {
    const b = tidy(rows).map((r) => r.boo).filter(Boolean);
    if (!b.length) return 'マイブーのセリフを1つ以上入れてください';
    if (b.length > LINE_MAX) return 'マイブーのセリフは' + LINE_MAX + '個までです（いま' + b.length + '個）';
    for (let i = 0; i < b.length; i++) {
      if (!sayable(b[i])) return 'マイブーの' + (i + 1) + '番目は、声にできる言葉がありません';
      if (b[i].length > CHARS) return 'マイブーの' + (i + 1) + '番目が長すぎます（' + CHARS + '字まで）';
    }
    if (b.join('').length > TOTAL) return 'マイブーのセリフが長すぎます（全部で' + TOTAL + '字まで）';
    if (prompt.length > PROMPT) return '台本が長すぎます（設定文と合わせて' + PROMPT + '字まで）';
    return '';
  }
  // 「名前：言葉」の形でまとめて貼った台本 → rows。名前に「ブー」が入る行か、番号つきの行がマイブー
  function paste(text) {
    const list = [];
    String(text || '').replace(/\*\*/g, '').split(/\r?\n/).forEach((l) => {
      l = l.replace(/^[\s★☆]+/, '').trim(); if (!l) return;
      const num = l.match(/^[0-9０-９]{1,2}[\s.．、:：)）]+(\S.*)$/), m = l.match(/^([^\s:：。、！？!?「」]{1,12})\s*[:：]\s*(.*)$/);
      if (num) list.push({ boo: true, t: num[1] });
      else if (m) { if (m[2]) list.push({ boo: /ブー|boo/i.test(m[1]), t: m[2] }); }
      else if (list.length) list[list.length - 1].t += '\n' + l;      // 名前の無い行は、前の人の続き
    });
    return pack(list);
  }
  const api = { MARK, parse, tidy, build, check, paste };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BooScript = api;
})(this);

/* 💬 マイブーの録音と再生（画面側）。window.BooVoice
 * ・録音：マイク → 端末の中で WAV（16kHz・1ch・16bit）に直す → base64。どの端末でも同じ形にするため（iPhone と Android で録音の形が違う）
 * ・再生：mp3（base64）の配列を、順番に続けて流す。Web Audio を使う（最初に指で押した時に unlock しておけば、返事が後から来ても iPhone で鳴る）
 * ・録音は端末にも残さない。使い終わったらマイクを離す
 */
'use strict';
window.BooVoice = (function () {
  const RATE = 16000, MAX_SEC = 55;
  let ctx = null, rec = null, playing = null;
  const supported = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder && (window.AudioContext || window.webkitAudioContext));
  function session(type) { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) {} } // iPhone：マナーモードでも鳴る・録音の後に小さい音にならないように
  // 音の出口（AudioContext）。iPhone は、画面を離れた時などに出口を止め、「動いている」と言いながら鳴らないことがある（WebKit 263627）。
  // だから：指で押す前には作らない／押すたびに生きているか確かめ、だめなら作り直す
  let born = 0, stale = false, seenT = 0, seenAt = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stale = true; ready = null; } });
  window.addEventListener('pageshow', (e) => { if (e.persisted) stale = true; });
  function audio() {
    if (!ctx || ctx.state === 'closed') { ctx = new (window.AudioContext || window.webkitAudioContext)(); born = seenAt = Date.now(); seenT = 0; stale = false; }
    if (ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    return ctx;
  }
  function dropCtx() { const c = ctx; ctx = null; if (c && c.state !== 'closed') { try { const p = c.close(); if (p && p.catch) p.catch(() => {}); } catch (e) {} } }
  // 指で押した時に呼ぶ。死んだ出口は捨てて、この場で作り直す
  function unlock(type) {
    session(type || 'playback');
    if (ctx) {
      const now = Date.now(), t = ctx.currentTime;
      const frozen = now - seenAt > 300 && t === seenT;                 // 時計が進んでいない＝鳴らない
      if (stale || (now - born > 1000 && (ctx.state !== 'running' || frozen))) dropCtx(); else if (t !== seenT) { seenT = t; seenAt = now; }
    }
    return audio();
  }
  // 音を開くのは、出口とは別の入れ物で（開くだけで出口を作らないように）
  function decode(buf) {
    const o = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
    return new Promise((ok, ng) => { const p = o.decodeAudioData(buf, ok, ng); if (p && p.catch) p.catch(ng); });
  }

  function toB64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
  function wav(f32) {
    const v = new DataView(new ArrayBuffer(44 + f32.length * 2));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + f32.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, f32.length * 2, true);
    for (let i = 0; i < f32.length; i++) { const x = Math.max(-1, Math.min(1, f32[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Uint8Array(v.buffer);
  }
  async function toWav(blob) {
    const src = await decode(await blob.arrayBuffer());
    const n = Math.min(Math.ceil(src.duration * RATE), MAX_SEC * RATE);
    const off = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, Math.max(1, n), RATE);
    const s = off.createBufferSource(); s.buffer = src; s.connect(off.destination); s.start();
    const out = await off.startRendering();
    return { b64: toB64(wav(out.getChannelData(0))), sec: out.duration };
  }

  // 録音を始める。onMax：長さの上限に来た時に呼ぶ
  async function start(onMax) {
    stopPlay(); unlock('play-and-record');
    const r = { chunks: [], dead: false }; rec = r;
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { if (rec === r) rec = null; session('auto'); throw e; }
    if (r.dead) { stream.getTracks().forEach((t) => t.stop()); return false; }   // 許可を聞いている間にやめた
    r.stream = stream;
    r.mr = new MediaRecorder(stream);
    r.mr.ondataavailable = (e) => { if (e.data && e.data.size) r.chunks.push(e.data); };
    r.done = new Promise((ok) => { r.mr.onstop = ok; });
    r.mr.start();
    r.timer = setTimeout(() => { if (rec === r && onMax) onMax(); }, MAX_SEC * 1000);
    return true;
  }
  function release(r) { clearTimeout(r.timer); if (r.stream) r.stream.getTracks().forEach((t) => t.stop()); session('playback'); }
  // 録音を終えて WAV にする
  // onFree：マイクを離した時に呼ぶ（WAV に直す間に相づちを流すため）
  async function stop(onFree) {
    const r = rec; rec = null;
    if (!r || !r.mr) { if (r) r.dead = true; return null; }
    if (r.mr.state !== 'inactive') r.mr.stop();
    await r.done; release(r); if (onFree) onFree();
    return toWav(new Blob(r.chunks, { type: r.mr.mimeType || (r.chunks[0] && r.chunks[0].type) || '' }));
  }
  // 録音を捨てる
  function cancel() {
    const r = rec; rec = null; if (!r) return;
    r.dead = true;
    if (r.mr && r.mr.state !== 'inactive') { try { r.mr.stop(); } catch (e) {} }
    release(r);
  }

  function stopPlay() { const p = playing; playing = null; if (p) { p.src.forEach((s) => { try { s.stop(); } catch (e) {} }); p.end(); } }
  const prep = (list) => Promise.all((list || []).map((b) => decode(Uint8Array.from(atob(b), (x) => x.charCodeAt(0)).buffer)));   // 先に開いておく（押した瞬間に流すため）
  // mp3 の配列を順に流す。鳴り終わるか止められたら終わる
  async function play(list) {
    stopPlay(); session('playback');
    const p = { src: [], end: null }; const over = new Promise((ok) => { p.end = ok; }); playing = p;
    const bufs = await prep(list);
    if (playing !== p) return;
    run(p, bufs);
    return over;
  }

  // ---------- 届いた声から順に流す（会話用） ----------
  // add(番号, mp3)：届いた順がばらばらでも、番号の順に続けて流す。null は飛ばす。lead(mp3)：先に流す相づち（番号の外）
  // finish(全部の数)：これで最後。on = { start: 返事の最初の声が鳴る時, end: 終わった・止められた, fail: 鳴り始めない }
  function queue(on) {
    stopPlay(); session('playback');
    const got = {}; let next = 0, at = 0, total = null, live = 0, begun = false, leading = null;
    const p = { src: [], end: () => { clearTimeout(p.t); on.end(); } }; playing = p;
    const mine = () => playing === p;
    const over = () => { if (mine() && total !== null && next >= total && !live) stopPlay(); };
    const put = (buf) => {
      const c = audio(), s = c.createBufferSource(); at = Math.max(at, c.currentTime + 0.02);
      s.buffer = buf; s.connect(c.destination); s.start(at); live++; s.onended = () => { live--; over(); }; p.src.push(s);
      const wait = at - c.currentTime; at += buf.duration; return { c, wait };
    };
    const pump = () => {
      while (mine() && !leading && got[next] !== undefined) {
        const b = got[next++]; if (!b) continue;
        const { c, wait } = put(b);
        if (!begun) { begun = true; const t0 = c.currentTime; on.start(wait); p.t = setTimeout(() => { if (mine() && !(c.state === 'running' && c.currentTime > t0)) { stopPlay(); dropCtx(); on.fail(); } }, START_MS); }
      }
      over();
    };
    const open = (b64) => prep([b64]).then((x) => x[0], () => null);
    return {
      lead(b64) { leading = open(b64).then((b) => { leading = null; if (b && mine() && !begun) put(b); pump(); }); },
      add(i, b64) { if (!b64) { got[i] = null; pump(); return; } open(b64).then((b) => { got[i] = b; pump(); }); },
      finish(n) { total = n; pump(); },
      stop() { if (mine()) stopPlay(); }
    };
  }

  // ---------- 台本モードの声：押した瞬間に流し、本当に鳴り始めたかを確かめる ----------
  // 流し方は2つ。ふつうの音楽プレーヤーの形（0）で流し、鳴り始めなければ Web Audio（1）で流し直す。鳴った方を次も使う
  const START_MS = 700;
  let way = 0, ready = null;
  const load = (list) => Promise.all((list || []).map(async (b) => {
    const bytes = Uint8Array.from(atob(b), (x) => x.charCodeAt(0));
    return { url: URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' })), buf: await decode(bytes.buffer) };
  }));
  function free(clips) { ready = null; (clips || []).forEach((c) => URL.revokeObjectURL(c.url)); }
  function el(clip) { const a = new Audio(); a.preload = 'auto'; a.src = clip.url; return a; }
  function cue(clip) { ready = clip ? { clip, a: el(clip) } : null; if (ready) ready.a.load(); }   // 次の声を先に読んでおく
  // on = { end: 鳴り終わった, fail: どちらの流し方でも鳴らなかった }。押した時の処理の中で呼ぶ
  function fire(clip, on, again) {
    stopPlay(); session('playback');
    const p = { src: [], end: () => clearTimeout(p.t) }; playing = p;
    const mine = way; let moved;
    const done = () => { if (playing === p) { stopPlay(); on.end(); } };
    const bad = () => {
      if (playing !== p) return;
      stopPlay(); ready = null; dropCtx(); way = 1 - mine;
      if (again) on.fail(); else fire(clip, on, true);
    };
    try {
      if (mine === 0) {
        const a = ready && ready.clip === clip ? ready.a : el(clip); ready = null;
        a.onended = done; a.onerror = bad;
        p.src.push({ stop: () => { a.onended = a.onerror = null; a.pause(); } });
        p.left = () => a.duration - a.currentTime; moved = () => a.currentTime > 0;
        const r = a.play(); if (r && r.catch) r.catch(bad);
      } else {
        const c = unlock(), s = c.createBufferSource(), t0 = c.currentTime;
        s.buffer = clip.buf; s.connect(c.destination); s.onended = done; s.start(); p.src.push(s);
        p.left = () => clip.buf.duration - (c.currentTime - t0); moved = () => c.state === 'running' && c.currentTime > t0;
      }
      p.t = setTimeout(() => { if (!moved()) bad(); }, START_MS);
    } catch (e) { console.warn('fire', e); bad(); }
  }
  const left = () => (playing && playing.left ? playing.left() : 0);   // いま流れている声の残り（秒）
  function run(p, bufs) {
    if (!bufs.length) { stopPlay(); return; }
    const c = audio(); let at = c.currentTime + 0.02;
    bufs.forEach((b, i) => {
      const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(at); at += b.duration; p.src.push(s);
      if (i === bufs.length - 1) s.onended = () => { if (playing === p) stopPlay(); };
    });
  }
  return { load, free, cue, fire, left, supported, unlock: () => unlock(), start, stop, cancel, play, queue, stopPlay, MAX_SEC, isPlaying: () => !!playing };
})();

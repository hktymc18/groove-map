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
  function audio() {
    if (!ctx || ctx.state === 'closed') ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    return ctx;
  }
  function decode(buf) { return new Promise((ok, ng) => { const p = audio().decodeAudioData(buf, ok, ng); if (p && p.catch) p.catch(ng); }); }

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
    stopPlay(); audio(); session('play-and-record');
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
  async function stop() {
    const r = rec; rec = null;
    if (!r || !r.mr) { if (r) r.dead = true; return null; }
    if (r.mr.state !== 'inactive') r.mr.stop();
    await r.done; release(r);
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
  // 開いておいた声を、待たずにすぐ流す（押した時の処理の中で呼ぶ）
  function playNow(buf) {
    stopPlay(); session('playback');
    const p = { src: [], end: () => {} }; playing = p; run(p, [buf]);
  }
  function run(p, bufs) {
    if (!bufs.length) { stopPlay(); return; }
    const c = audio(); let at = c.currentTime + 0.02;
    bufs.forEach((b, i) => {
      const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(at); at += b.duration; p.src.push(s);
      if (i === bufs.length - 1) s.onended = () => { if (playing === p) stopPlay(); };
    });
  }
  return { prep, playNow, supported, unlock: audio, start, stop, cancel, play, stopPlay, MAX_SEC, isPlaying: () => !!playing };
})();

/**
 * NAVIGATOR Beauty：お客さんの情報を消す（受付 v216）
 *   onGone … ユーザーの名簿（checkinUsers/{番号}）が消えた時（index.js の beautyUserGone から）。
 *     カードとその下（目標・毎日の記録・プロフィール・バディ・ラウンジの控えなど）・相談と写真・通知の送り先・ラウンジの投稿・
 *     登録の申し込み・紹介者が書いた「その後」を消す。まだ対応が終わっていない報告のある相談は残す（確かめるため。expire も残す）
 *   expire … 毎日20時（beautyDaily から）。写真は送ってから90日、相談は最後のやりとりから365日、
 *     受付されなかった申し込みは30日で消す
 * 出席の記録と、紹介者の NAVIGATOR のユーザー台帳の写しは消さない。
 * firebase-admin はここでは読み込まない（テストで、にせの db を渡せるように）
 */
const DAY = 86400000, IMG_DAYS = 90, DM_DAYS = 365, APPLY_DAYS = 30;
const ms = (a) => (a && a.toMillis ? a.toMillis() : typeof a === 'number' ? a : (Date.parse(a) || 0));
const openRep = (t) => !!(t.rep && !t.repDone);

async function wipe(ref) {   // この書類と、その下を全部消す（下から）
  for (const c of await ref.listCollections()) {
    const qs = await c.get();
    for (const d of qs.docs) await wipe(d.ref);
  }
  await ref.delete();
}

async function onGone(db, uid, u) {
  const out = { dm: 0, kept: 0, lounge: 0, apply: 0 }, tk = (u && u.cardToken) || '';
  // 名簿に戻っている（作り直した）時は何もしない
  if ((await db.collection('checkinUsers').doc(uid).get()).exists) return { skip: 'exists' };
  if (typeof tk === 'string' && tk.length === 32) {
    const bd = await db.collection('cards').doc(tk).collection('buddy').doc('me').get();
    const k = bd.exists ? (bd.data() || {}).k : '';
    if (k) await wipe(db.collection('ckBuddy').doc(k));
    for (const d of (await db.collection('ckDm').where('tk', '==', tk).get()).docs) {
      if (openRep(d.data() || {})) { out.kept++; continue; }
      await wipe(d.ref); out.dm++;
    }
    await wipe(db.collection('cards').doc(tk));
    await db.collection('ckBind').doc(tk).delete();
  }
  await db.collection('ckPush').doc(uid).delete();
  await db.collection('ckFollow').doc(uid).delete();
  await db.collection('cardClaims').doc(uid).delete();
  for (const d of (await db.collection('ckLounge').where('uid', '==', uid).get()).docs) { await wipe(d.ref); out.lounge++; }
  for (const d of (await db.collection('ckApply').where('uid', '==', uid).get()).docs) { await d.ref.delete(); out.apply++; }
  return out;
}

async function expire(db, now, del) {
  const out = { dm: 0, img: 0, apply: 0 };
  for (const d of (await db.collection('ckDm').where('upAt', '<', now - DM_DAYS * DAY).limit(200).get()).docs) {
    if (openRep(d.data() || {})) continue;
    await wipe(d.ref); out.dm++;
  }
  // 写真：imgAt＝いちばん古い写真の時刻（ない相談は、1回数えて入れる）
  const cut = now - IMG_DAYS * DAY;
  for (const d of (await db.collection('ckDm').where('imgN', '>', 0).get()).docs) {
    const t = d.data() || {};
    if (openRep(t) || (t.imgAt && t.imgAt >= cut)) continue;
    let n = 0, kb = 0, old = 0;
    for (const m of (await d.ref.collection('m').get()).docs) {
      const x = m.data() || {};
      if (typeof x.img !== 'string' || !x.img) continue;
      const at = ms(x.at);
      if (at < cut) { await m.ref.update(Object.assign({ img: del }, x.t ? {} : { t: '（写真は90日たったので消えました）' })); out.img++; continue; }
      n++; kb += Math.round(x.img.length * 3 / 4 / 1024); if (!old || at < old) old = at;
    }
    await d.ref.update({ imgN: n, imgKB: kb, imgAt: old });
  }
  for (const st of ['wait', 'ng']) {
    for (const d of (await db.collection('ckApply').where('st', '==', st).get()).docs) {
      const at = ms((d.data() || {}).at);
      if (at && at < now - APPLY_DAYS * DAY) { await d.ref.delete(); out.apply++; }
    }
  }
  return out;
}

module.exports = { onGone, expire };

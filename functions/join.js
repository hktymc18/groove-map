/**
 * NAVIGATOR Beauty：はじめての方の登録 → すぐカードを使える（受付 v185）
 *   onApply … 登録ページで ckApply/{id}（st: 'wait'）が作られた時（index.js の beautyJoin から）
 *     オーナーが「すぐ使える」をオンにしている時（checkinConfig/beauty.instant == true）だけ動く。オフなら今までどおり受付で登録
 *     入口は紹介者の QR（ckJoin kind 'ref'）と友だちの招待リンク（'friend'）だけ。会場の QR（'venue'）は使わない（v185 でなくした）
 *     紹介者・ユニオン・招待した人は、入口（ckJoin）の値を使う（登録ページから来た値は使わない）
 *     いたずら対策：1つの入口から、1日（日本時間）10人まで。こえたら st: 'ng'（ng: 'limit'）→ 受付で受付票を読めば登録できる
 *     作るもの（受付の ckCreateUser と同じ形・来場は 0 回）：checkinUsers/{番号}・cards/{トークン}・cardClaims/{番号}、ckApply は done
 *     友だちの招待の「来てくれた」は、はじめて受付に来た時（受付の画面が cards の invUid を見て付ける）
 * firebase-admin はここでは読み込まない（テストで、にせの db を渡せるように）
 */
const crypto = require('crypto');
const LIMIT = 10;
const dayStartJst = (now) => { const j = now + 9 * 3600000; return j - (j % 86400000) - 9 * 3600000; };

async function onApply(db, id, a, now, ts) {
  if (!a || a.st !== 'wait') return { skip: 'not wait' };
  const cfg = await db.collection('checkinConfig').doc('beauty').get();
  // 受付 v199：ユニオンごと（un.{ユニオン}.instant）。ユニオンに決めていない時は、前の全体のスイッチ（instant）
  const cd = cfg.exists ? cfg.data() || {} : {}, uc = (cd.un || {})[a.union || ''] || {};
  if (!(typeof uc.instant === 'boolean' ? uc.instant : cd.instant === true)) return { skip: 'off' };
  const ref = db.collection('ckApply').doc(id);
  const ng = async (why) => { await ref.set({ st: 'ng', ng: why, ngAt: now }, { merge: true }); return { ng: why }; };
  const js = await db.collection('ckJoin').doc(String(a.join || '_')).get();
  const j = js.exists ? js.data() || {} : null;
  if (!j || (j.kind !== 'ref' && j.kind !== 'friend') || !j.union || !j.refNo) return ng('join');
  const name = String(a.name || '').replace(/\s+/g, ' ').trim();
  if (!name || name.length > 40) return ng('name');
  // 1つの入口から、今日（日本時間）すぐ登録された人の数
  const from = dayStartJst(now);
  const qs = await db.collection('ckApply').where('join', '==', a.join).get();
  const n = qs.docs.filter((d) => { const x = d.data() || {}; return d.id !== id && x.self === true && (+x.selfAt || 0) >= from; }).length;
  if (n >= LIMIT) return ng('limit');
  const uid = 'u' + now + String(1000 + crypto.randomInt(9000)), token = crypto.randomBytes(16).toString('hex');
  const who = { name, union: j.union, referrer: String(j.refName || ''), referrerNo: String(j.refNo || '') };
  const u = Object.assign({ uid, cardToken: token, active: true, visits: 0, firstEv: '', lastEv: '', lastAt: now, createdAt: ts, createdBy: 'self', byName: '登録ページ' }, who);
  const c = Object.assign({ kind: 'user', no: uid, active: true, visits: 0, createdAt: ts }, who);
  if (j.kind === 'friend' && j.invUid) { u.invUid = String(j.invUid); u.invName = String(j.invName || ''); c.invUid = String(j.invUid); }
  const b = db.batch();
  b.set(db.collection('checkinUsers').doc(uid), u);
  b.set(db.collection('cards').doc(token), c);
  b.set(db.collection('cardClaims').doc(uid), { t: token });
  b.set(ref, { st: 'done', tok: token, uid, doneAt: ts, by: 'self', self: true, selfAt: now, name, refName: who.referrer, refNo: who.referrerNo }, { merge: true });
  await b.commit();
  return { uid };
}

module.exports = { onApply, LIMIT };

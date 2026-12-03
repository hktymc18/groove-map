// v937：カードコレクションの「紐付いていません」の案内。ユニオン管理者には自分で紐付ける案内とボタンを出す（架空のデータだけ）
const T = require('../lib/head.js')();
const { w, c, sleep } = T;
T.run(async () => {
  T.login();
  const g = () => { const d = w.document.createElement('div'); d.innerHTML = w._cardColGuide(); return d; };
  w.currentUser.ckNo = '';
  const realOwner = w.isOwnerUid; w.isOwnerUid = () => false;
  w._canAdmPanel = () => false;
  let d = g();
  c('ふつうのメンバー：管理者にお願いする案内・ボタン無し', /ユニオンの管理者に/.test(d.textContent) && !d.querySelector('button'), d.textContent.slice(0, 120));
  w._canAdmPanel = () => true;
  d = g();
  c('ユニオン管理者：自分で紐付ける案内', /自分の行の「🎫 受付の名簿と紐付ける」/.test(d.textContent) && !/ユニオンの管理者に/.test(d.textContent), d.textContent.slice(0, 120));
  c('ユニオン管理者：「アカウント管理を開く」ボタンがある', !!d.querySelector('button') && /アカウント管理を開く/.test(d.querySelector('button').textContent));
  w._canAdmPanel = () => false; w.isOwnerUid = () => true;
  d = g();
  c('オーナー：今まで通りボタンがある', !!d.querySelector('button'));
  w.isOwnerUid = realOwner;
  w.cardColOpen(); await sleep(10);
  c('開いても止まらない（画面が出る）', !!w.document.getElementById('cardColOv'));
  w.cardColClose();
});

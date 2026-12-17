// v952：PC の左メニューに「設定」。スマホと同じ設定のページ（通知・カレンダー・見た目・プロフィール…）を、左メニューの右に開く（架空のデータ）
const T = require('../lib/head.js')();
const { w, c, sleep, setWH, $, $$ } = T;
T.run(async () => {
  T.login(); setWH(1440, 900); w._uxSync && w._uxSync();
  w.switchView('home'); await sleep(40);
  const it = $('#pcsSet');
  c('左メニューに「設定」がある（使い方の下）', !!it && /設定/.test(it.textContent) && it.previousElementSibling && it.previousElementSibling.id === 'pcsGuide');
  it.click(); await sleep(40);
  const pg = $('#setPg');
  c('押すと設定のページが開く（スマホと同じ中身）', !!pg && /設定/.test(pg.textContent) && /通知/.test(pg.textContent) && /カレンダー/.test(pg.textContent) && /見た目/.test(pg.textContent) && /プロフィール/.test(pg.textContent));
  c('PC は左メニューの右に開く（左メニューは見えたまま）', pg.classList.contains('st-pc') && pg.style.left === (($('#pcSidebar') || {}).offsetWidth || 0) + 'px' && !!pg.querySelector('.st-in'));
  c('左メニューの「設定」が選ばれた印になる', it.classList.contains('active'));
  w.setOpen('ntf'); await sleep(40);
  c('通知のページ（オン・オフ）', /予定・タスクの時刻にこの端末へ通知します/.test($('#setPg').textContent));
  w.setOpen(); await sleep(20);
  w.switchView('current'); await sleep(60);
  c('左メニューで別の画面へ行くと、設定は閉じる', !$('#setPg') && !$('#pcsSet').classList.contains('active'));
  // 左下の自分の名前からも
  const me = $('#pcsMe');
  if (me) { me.click(); await sleep(40); c('左下の自分の名前を押しても、設定のページ', !!$('#setPg')); w.setClose(); }
  // スマホは今まで通り（全画面・st-pc なし）
  setWH(390, 844); w._uxSync && w._uxSync(); await sleep(30);
  w.setOpen(); await sleep(30);
  c('スマホは今まで通り（左にずらさない）', !!$('#setPg') && !$('#setPg').classList.contains('st-pc') && $('#setPg').style.left === '' && !$('#setPg .st-in'));
  w.setClose();
});

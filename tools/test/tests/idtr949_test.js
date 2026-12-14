// v949：研修の記録で現状のタイトルが進んだら、理想MAPの同じ人も進む（理想が先・理想で上にしてある人はそのまま）。名前はすべて架空
const T = require('../lib/head.js')();
const { w, c, sleep, setWH } = T;
T.run(async () => {
  T.login(); setWH(390, 844);
  w.state.isEditor = true;
  const M = (id, fn, t, p, o) => Object.assign({ id, lastName: '見本', firstName: fn, title: t, parentId: p, mapType: 'both' }, o || {});
  w.state.members = [M('r', '一郎', 'BR', ''), M('k', '研修', 'マケ', 'r', { traineeHistory: [{ status: 'マケ', date: '2026-12-01', result: 'next' }] }),
    M('a', '先行', 'マケ', 'r'), M('b', '上', 'マケ', 'r'), M('g', '卒業', 'CO', 'r'), M('o', '流れ', 'OUT', 'r')];
  const ideal = JSON.parse(JSON.stringify(w.state.members)).map(m => Object.assign(m, { mapType: 'ideal' }));
  ideal.find(m => m.id === 'a').title = 'PA';   // 理想の方が先
  ideal.find(m => m.id === 'b').title = 'LOI';  // 理想で研修生より上
  ideal.find(m => m.id === 'o').title = 'PG';
  ideal.push(Object.assign(M('n', '新人', '', 'r'), { mapType: 'ideal', idealNew: true }));
  w.state.idealMembers = ideal;
  const I = (id) => w.membersForMap('ideal').find(m => m.id === id);
  c('はじめは理想もマケ', I('k').title === 'マケ');
  // メンバー画面（現状）で PA を「進んだ」で記録
  w.ppOpen('k', 'current'); await sleep(30);
  w._trAddRec(w._ppM(), 'PA', '2026-12-14', '', 'next'); await sleep(30);
  w.ppClose();
  c('現状は PA', w.state.members.find(m => m.id === 'k').title === 'PA');
  c('理想MAPも PA になる', I('k').title === 'PA', I('k').title);
  c('理想MAPの研修の記録も同じ', (I('k').traineeHistory || []).map(h => h.status).join() === 'マケ,PA');
  // 予定（まだ進んでいない）は、タイトルを進めない
  w._trAddRec(w.state.members.find(m => m.id === 'k'), '面談', '2026-12-20', '', 'planned');
  c('予定ではタイトルは進まない（理想も PA のまま）', I('k').title === 'PA' && w.state.members.find(m => m.id === 'k').title === 'PA');
  // 理想の方が先・理想で上・新しく足した人・流れた人はそのまま
  w.state.members.find(m => m.id === 'a').title = 'PG';
  c('理想の方が先（理想 PA・現状 PG）はそのまま', I('a').title === 'PA');
  c('理想で LOI にしてある人はそのまま', I('b').title === 'LOI');
  c('理想で足した新しい人は変えない', I('n').title === '');
  c('現状で流れた（OUT）人は、理想は変えない', I('o').title === 'PG');
  // 現状で研修生を卒業（B1）したら理想も
  w.state.members.find(m => m.id === 'g').title = 'B1';
  c('現状で B1 になったら、理想の研修生も B1', I('g').title === 'B1');
  // 理想MAPのカード（画面の行）
  w.switchView('ideal'); await sleep(200);
  const els = [...w.document.querySelectorAll('[onclick*="\'k\'"]')].filter(e => /見本/.test(e.textContent) && /研修/.test(e.textContent));
  const tx = els.length ? els.sort((a, b) => a.textContent.length - b.textContent.length)[0].textContent.replace(/\s+/g, ' ') : '';
  c('理想MAPの画面で、その人の札が PA（マケではない）', /PA/.test(tx) && !/マケ/.test(tx), tx.slice(0, 80));
});

// v949：③「必要なフロント」は誰でも手で入れられる（組織が15人より少なくても）。④フロントのペースは今月から12か月、締め切りより先も入れられる（架空のデータ）
const T = require('../lib/head.js')();
const { w, c, sleep, setWH, $, $$ } = T;
T.run(async () => {
  T.login(); setWH(390, 844); w._uxSync && w._uxSync();
  // 組織 5人（15人より少ない＝③の表は鍵）
  const ms = [{ id: 'r', lastName: '架空', firstName: '一郎', title: 'ゴールド', parentId: '', mapType: 'both', ptCurrent: 1500 }];
  for (let i = 0; i < 5; i++) ms.push({ id: 'x' + i, lastName: '見本' + i, firstName: '太', title: i < 1 ? 'BR' : 'B1', parentId: 'r', mapType: 'both' });
  w.state.members = ms; w.state.idealMembers = []; w.switchView('plan'); await sleep(30);
  const cur = w._p2Ym(0);
  w._p2().next = { title: 'EMERALD', tm: true, inc: 0, deadline: w._p2YmAdd(cur, 6) };
  w.p2Go('year'); await sleep(40);
  let C = w._p2YrCalc();
  c('③の表は15人より少ないので鍵のまま', !!$('.yr-lock') && !$('table.yr-gp'));
  const inp = () => $('.yr-calc .yr-nfr input');
  c('鍵でも「必要なフロント」は入れる欄になっている（自動の数が薄く）', !!inp() && inp().value === '' && inp().placeholder === String(C.needFrA), inp() && inp().placeholder);
  const auto = C.needFr;
  // 手で入れる
  inp().value = '7'; inp().dispatchEvent(new w.Event('change')); await sleep(30);
  C = w._p2YrCalc();
  c('手で 7 と入れると、必要なフロントは 7 人', C.needFr === 7 && C.nfrMan && w._p2Yr().nfr === 7);
  c('見出しに「手入力」・「自動に戻す」が出る', /手入力/.test($('.yr-calc').textContent) && /自動（\d+人）に戻す/.test($('.yr-calc').textContent));
  c('④の合計も 7 人で比べる', /\/ 7人/.test($('.yr-psum').textContent), $('.yr-psum').textContent);
  w.p2YrEven(); await sleep(30);
  C = w._p2YrCalc();
  const tot = C.months.reduce((a, ym) => a + (+w._p2FrontTgt(ym) || 0), 0);
  c('「均等に割り振る」は 7 人を締め切りまでの月に分ける', tot === 7, tot);
  const sm = w._p2YrSumHtml(C, true).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  c('サマリーの必要なフロントも 7 人', /必要なフロント 7 人/.test(sm), sm.slice(0, 60));
  // 空にすると自動に戻る
  w.p2YrNfr(''); await sleep(20);
  C = w._p2YrCalc();
  c('空にすると自動の数に戻る', !C.nfrMan && C.needFr === auto && w._p2Yr().nfr === undefined);
  // ④ 12か月
  const boxes = $$('.yr-pace > div:not(.yr-pdl)');
  c('④は今月から12か月の欄', boxes.length === 12 && C.monthsX.length === 12 && C.monthsX[0] === cur, boxes.length);
  const af = $$('.yr-pace > div.af');
  c('締め切りより先の月は薄い色で、入れられる', af.length === 12 - C.months.length && af.every((d) => d.querySelector('input')), af.length);
  c('締め切りの線が、締め切りの月のすぐ後にある', (() => { const kids = [...$('.yr-pace').children]; const k = kids.findIndex((d) => d.classList.contains('yr-pdl')); return k === C.months.length; })());
  // 締め切りの先に入れる
  const later = C.monthsX[C.months.length + 1];
  w.p2YrF(later, '3'); await sleep(30);
  c('締め切りの先の月に 3 人 → 計画シートの数（月の目標）と同じに入る', +w._p2FrontTgt(later) === 3 && +w._p2M(later).front === 3);
  c('合計は締め切りまでの分だけ・その先は別に出る', /その先（\d+月〜）3人/.test($('.yr-sec .yr-paft').textContent.replace(/\s/g, '')), $('.yr-paft') && $('.yr-paft').textContent);
  C = w._p2YrCalc();
  c('合計（締め切りまで）には入らない', !new RegExp('^合計 ' + 3).test($$('.yr-psum')[0].textContent));
  c('①の線のフロント数にも、その先の数が薄く出る', $$('.yr-g .fv.dm').some((x) => x.textContent.trim() === '3'));
  // 締め切りを過ぎた人
  w._p2().next = { title: 'EMERALD', tm: true, inc: 0, deadline: w._p2YmAdd(cur, 2) };
  w.renderPlan(); await sleep(30);
  C = w._p2YrCalc();
  c('締め切りを過ぎても、12か月の欄は出て入れられる', C.months.length === 0 && $$('.yr-pace input').length === 12, $$('.yr-pace input').length);
  c('「締め切りは過ぎました」の線が先頭に出る', /締め切りは過ぎました/.test($('.yr-pace').firstElementChild.textContent));
  // PC でも同じ
  setWH(1440, 900); w._uxSync && w._uxSync(); w._p2().next = { title: 'EMERALD', tm: true, inc: 0, deadline: w._p2YmAdd(cur, 6) }; w.renderPlan(); await sleep(40);
  c('PCでも ③ の入れる欄と ④ の12か月', !!$('.yr-calc .yr-nfr input') && $$('.yr-pace input').length === 12);
});

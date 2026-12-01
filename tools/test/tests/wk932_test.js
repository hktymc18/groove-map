// v932：週表示の字を大きく（パソコンだけ）。1時間 60px・短い予定は時刻と名前を1行。スマホは今まで通り（架空のデータ）
const T = require('../lib/head.js')();
const { w, c, sleep } = T;
T.run(async () => {
  T.login();
  const d0 = w.evYmd(new w.Date());
  const E = (id, t, et, title) => ({ id, date: d0, time: t, endTime: et, title, type: 'event', memberIds: [], createdAt: d0 + 'T00:00:00' });
  w.state.events = [E('e1', '20:00', '21:00', '見本PG'), E('e2', '14:00', '14:30', '見本の短い予定')];
  const hours = () => [...w.document.querySelectorAll('#wkvCanvas .dayv-hour')].map((x) => parseFloat(x.style.top));
  const ev = (id) => w.document.querySelector('#wkvCanvas .dayv-ev[data-eid="' + id + '"]');
  console.log('=== スマホ（今まで通り） ===');
  w.matchMedia = (q) => ({ matches: false, media: q, addListener() {}, removeListener() {} });
  w.renderWeek(); await sleep(20);
  c('スマホは1時間 48px（今まで通り）', hours()[1] - hours()[0] === 48, hours().slice(0, 3).join());
  c('予定は出る', !!ev('e1') && !!ev('e2'));
  console.log('=== パソコン ===');
  let asked = '';
  w.matchMedia = (q) => { asked = q; return { matches: true, media: q, addListener() {}, removeListener() {} }; };
  w.renderWeek(); await sleep(20);
  c('パソコンかどうかは CSS と同じ条件で見る', asked === '(min-width:768px) and (min-height:501px)', asked);
  c('パソコンは1時間 60px', hours()[1] - hours()[0] === 60, hours().slice(0, 3).join());
  c('1時間の予定の高さは 58px（60px－すき間）', parseFloat(ev('e1').style.height) === 58, ev('e1').style.height);
  c('30分の予定は「1行」の印（時刻と名前を横に並べる）', ev('e2').classList.contains('one') && !ev('e1').classList.contains('one'));
  const css = [...w.document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
  const blk = (css.match(/@media\(min-width:768px\) and \(min-height:501px\)\{\s*\.wkv-days span[\s\S]*?\n\}/) || [''])[0];
  c('パソコンの字の大きさ：名前 13px・時刻 11px・日付 15px・終日 12px・左の時刻 12px',
    /\.wkv-col \.dayv-ev\{font-size:13px/.test(blk) && /\.dayv-ev \.t\{font-size:11px/.test(blk) && /\.wkv-days span\{font-size:15px/.test(blk)
    && /\.wkv-allday \.ev-bar\{font-size:12px/.test(blk) && /\.dayv-hour\{font-size:12px/.test(blk), blk.slice(0, 120));
  c('スマホの大きさ（9px・8px）は変えていない', /\.wkv-col \.dayv-ev\{font-size:9px/.test(css) && /\.wkv-col \.dayv-ev \.t\{font-size:8px/.test(css));
});

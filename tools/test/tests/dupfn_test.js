// 同じ名前の関数を2つ作っていないか（後ろの物だけが使われて、前の方を使う所が黙って壊れる）
//   2026-12：受付の ckUnionNames が2つあり、新規登録で「一覧から選んでください」と必ず止まっていた
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '../../../');
// 前からある物（どちらでも困らないのを見てある）。ここには足さず、名前を変える
const OLD = { 'app.js': ['_p2SumCss', '_p2YmAdd'], 'checkin/index.html': ['ckNormNo', 'copyText', 'ckTsMs'] };
let ng = 0;
Object.keys(OLD).forEach((f) => {
  const N = {};
  fs.readFileSync(R + f, 'utf8').split('\n').forEach((l, i) => {
    const m = /^(?:async )?function\s+([\w$]+)\s*\(/.exec(l);
    if (m) (N[m[1]] = N[m[1]] || []).push(i + 1);
  });
  const D = Object.keys(N).filter((k) => N[k].length > 1 && OLD[f].indexOf(k) < 0);
  console.log((D.length ? 'FAIL' : 'PASS') + ': ' + f + ' に同じ名前の関数が2つ無い' + (D.length ? '  ' + D.map((k) => k + '（' + N[k].join('・') + '行）').join(' ') : ''));
  if (D.length) ng++;
});
console.log(ng ? 'NG ' + ng : 'ALL PASS');
process.exit(ng ? 1 : 0);

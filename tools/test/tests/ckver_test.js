// 受付の APP_VER と CHANGELOG の決まり（ブラウザ不要）：番号に重なりが無い・新しい順・先頭が APP_VER と同じ
//   2026/12 に、別の作業と同じ番号（v180・v181）を付けてしまい、📣お知らせが新しい更新として出なかったため
const fs = require('fs'), path = require('path');
const H = fs.readFileSync(path.join(__dirname, '../../../checkin/index.html'), 'utf8');
let fails = 0;
const c = (n, ok, info) => { console.log((ok ? 'PASS' : 'FAIL') + ': ' + n + (ok || info === undefined ? '' : '  ' + info)); if (!ok) fails++; };
const ver = (H.match(/var APP_VER = 'v(\d+)';/) || [])[1];
const i = H.indexOf('var CHANGELOG'), j = H.indexOf('\n];', i);
const vs = [...H.slice(i, j).matchAll(/^\s*\{ v: 'v(\d+)'/gm)].map(m => +m[1]);
c('APP_VER がある', !!ver);
c('CHANGELOG がある', vs.length > 10, vs.length);
c('CHANGELOG の先頭が APP_VER と同じ', vs[0] === +ver, 'APP_VER=v' + ver + ' 先頭=v' + vs[0]);
const OLD = [40];   // 昔からの重なり（2026/10/09 に v40 が2つ）。これ以外は認めない
const dup = vs.filter((v, k) => vs.indexOf(v) !== k && OLD.indexOf(v) < 0);
c('番号に重なりが無い', dup.length === 0, 'v' + dup.join(', v'));
const bad = vs.filter((v, k) => k > 0 && (v > vs[k - 1] || (v === vs[k - 1] && OLD.indexOf(v) < 0)));
c('新しい順に並んでいる', bad.length === 0, 'v' + bad.join(', v'));
console.log(fails ? 'FAILED ' + fails : 'ALL PASS');
process.exit(fails ? 1 : 0);

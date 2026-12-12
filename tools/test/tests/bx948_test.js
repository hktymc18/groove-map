// v948：受付の「ユニオンごとの Beauty」（checkinConfig/beauty.un）で、自分のユニオンが「Beauty を使う」なら、台帳への取り込み（_bxOn）が使える。架空データ
const T = require('../lib/head.js')();
const { w, c } = T;
T.run(async () => {
  T.login();
  w.eval("_bxTesters = []; _bxUn = {};");
  w.eval("currentUser = Object.assign({}, currentUser, { uid: 'zzz-not-owner', union: 'REVE' });");
  c('ユニオンの設定が無ければ使えない（確認メンバーでもない）', w.eval('_bxOn()') === false);
  w.eval("_bxUn = { REVE: { on: true } };");
  c('自分のユニオンが「Beauty を使う」なら使える', w.eval('_bxOn()') === true);
  w.eval("currentUser.union = 'REVE東京';");
  c('名前で始まるユニオン（REVE東京）も同じユニオンとして使える', w.eval('_bxOn()') === true);
  w.eval("_bxUn = { REVE: { on: false }, ANTARES: { on: true } };");
  c('自分のユニオンがオフ・ほかのユニオンがオンなら使えない', w.eval('_bxOn()') === false);
  c('APP_JS_VERSION v948 以上', +(/APP_JS_VERSION = 'v(\d+)'/.exec(require('fs').readFileSync(require('path').join(__dirname, '../../../app.js'), 'utf8')) || [0, 0])[1] >= 948);
});

// 💬 マイブーの台本（myboo/script.js）：読む・書く・貼り付け。関数（boo-voice.js）の読み方とそろっているか
const path = require('path'), R = path.join(__dirname, '../../..');
const S = require(R + '/myboo/script.js'), V = require(R + '/functions/boo-voice.js');
let ng = 0; const c = (n, ok, x) => { console.log((ok ? 'PASS: ' : 'FAIL: ') + n + (ok ? '' : ' → ' + JSON.stringify(x))); if (!ok) ng++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const old = '架空の相方。\n1 決まり\n\n【セリフ】\n1 どうも。\n2 なんでやねん！\nメモの行';
const p = S.parse(old);
c('カンペの無い、今までの台本が読める', eq(p.rows, [{ me: '', boo: 'どうも。' }, { me: '', boo: 'なんでやねん！' }]) && p.base === '架空の相方。\n1 決まり' && p.rest === 'メモの行', p);
const rows = [{ me: 'はじめます\n3 人目です', boo: 'どうも。' }, { me: '', boo: '' }, { me: 'つなぎ', boo: ' ' }, { me: 'ツッコミ', boo: '12パーセント\nです。' }, { me: 'もうええわ', boo: '' }];
const t = S.build(p, rows);
c('書いて読むと元に戻る（空の行は消え、カンペは次へつながる）', eq(S.parse(t).rows, [{ me: 'はじめます\n3 人目です', boo: 'どうも。' }, { me: 'つなぎ\nツッコミ', boo: '12パーセント です。' }, { me: 'もうええわ', boo: '' }]), S.parse(t).rows);
c('設定文と、台本ではない行は残る', t.startsWith('架空の相方。\n1 決まり\n') && t.endsWith('\nメモの行'), t);
c('関数が声にするのはマイブーのセリフだけ（カンペは声にしない）', eq(V.scriptLines(t), ['どうも。', '12パーセント です。']), V.scriptLines(t));
c('もう一度書いても変わらない', S.build(S.parse(t), S.parse(t).rows) === t);
c('名前つきの台本を貼れる', eq(S.paste('**架空**：どうもー！\n**ブー**：マイブーです。\n\n★**架空**：続き\n次の行\n★マイブー: はい。\n3 番号の行\n架空：もういいよ'),
  [{ me: 'どうもー！', boo: 'マイブーです。' }, { me: '続き\n次の行', boo: 'はい。' }, { me: '', boo: '番号の行' }, { me: 'もういいよ', boo: '' }]), S.paste('架空：a\nブー：b'));
const ck = (r) => S.check(r, S.build({ base: '', rest: '' }, r));
c('セリフ無し・絵文字だけ・長すぎ・多すぎを断る', ck([{ me: 'a', boo: '' }]) && ck([{ me: '', boo: '😀' }]) && ck([{ me: '', boo: 'あ'.repeat(201) }]) && ck(Array(41).fill({ me: '', boo: 'あ' })) && ck([{ me: 'あ'.repeat(8000), boo: 'あ' }]) && ck([{ me: '', boo: 'あ' }]) === '');
console.log(ng ? 'NG ' + ng : 'ALL PASS'); process.exit(ng ? 1 : 0);

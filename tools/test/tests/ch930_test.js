// v930：経由（結合経由）の共有でも編集できる（架空のデータだけ）
//   aaa → bbb に編集可。bbb（自分）は aaa を結合して、ccc に編集可・ddd に閲覧のみで共有
const T = require('../lib/head.js')();
const { w, c, sleep } = T;
T.run(async () => {
  T.login();
  const toasts = []; w.toast = (t) => toasts.push(t);
  const sets = [];
  let DB = {};
  w.fsGet = (p) => Promise.resolve(DB[p] ? JSON.parse(JSON.stringify(DB[p])) : null);
  w.fsGetCol = (p) => Promise.resolve(Object.keys(DB).filter((k) => k.indexOf(p + '/') === 0 && k.slice(p.length + 1).indexOf('/') < 0).map((k) => Object.assign({ id: k.slice(p.length + 1) }, DB[k])));
  let deny = () => false;
  w.fsSet = (p, d) => { sets.push([p, JSON.parse(JSON.stringify(d))]); if (deny(p, d)) return Promise.reject(new Error('denied')); DB[p] = Object.assign({}, DB[p] || {}, d); return Promise.resolve(); };
  const me = w.currentUser.uid;
  console.log('=== ① 配る（propagateDerivedShares） ===');
  w.state.mergedMaps = [{ uid: 'aaa', name: '見本 aaa' }];
  DB = { ['maps/aaa/shared/' + me]: { perm: 'edit', derived: false }, ['maps/' + me + '/shared/ccc']: { perm: 'edit', recipientUid: 'ccc', email: 'c@example.com' },
    ['maps/' + me + '/shared/ddd']: { perm: 'view', recipientUid: 'ddd', email: 'd@example.com' }, ['maps/' + me + '/shared/eee']: { perm: 'edit', recipientUid: 'eee', derived: true, via: 'zzz' } };
  w.propagateDerivedShares(); await sleep(40);
  const last = (p) => sets.filter((x) => x[0] === p).pop();
  c('自分が編集可で共有されていて、相手に編集可 → 「編集可」で配る', last('maps/aaa/shared/ccc') && last('maps/aaa/shared/ccc')[1].perm === 'edit' && last('maps/aaa/shared/ccc')[1].derived === true && last('maps/aaa/shared/ccc')[1].via === me);
  c('相手に閲覧のみ → 「閲覧のみ」で配る', last('maps/aaa/shared/ddd')[1].perm === 'view');
  c('経由で届いた相手（自分の MAP も経由の共有）→ 閲覧のみ（今まで通り配る）', last('maps/aaa/shared/eee') && last('maps/aaa/shared/eee')[1].perm === 'view');
  sets.length = 0;
  DB['maps/aaa/shared/' + me].perm = 'view';
  w.propagateDerivedShares(); await sleep(40);
  c('自分が閲覧のみで共有されている → 相手が編集可でも「閲覧のみ」で配る', last('maps/aaa/shared/ccc')[1].perm === 'view');
  sets.length = 0;
  DB['maps/aaa/shared/' + me].perm = 'edit';
  deny = (p, d) => p === 'maps/aaa/shared/ccc' && d.perm === 'edit';
  w.propagateDerivedShares(); await sleep(40);
  const cc = sets.filter((x) => x[0] === 'maps/aaa/shared/ccc').map((x) => x[1].perm).join();
  c('「編集可」で配れなかった時（ルールが拒否）は「閲覧のみ」で配り直す', cc === 'edit,view', cc);
  deny = () => false;
  console.log('=== ② 持ち主の一覧（編集を止める・許す） ===');
  let box = w.document.getElementById('shareUserList'); if (!box) { box = w.document.createElement('div'); box.id = 'shareUserList'; w.document.body.appendChild(box); }
  DB = { ['maps/' + me + '/shared/ccc']: { perm: 'edit', derived: true, via: 'bbb', viaName: '見本 経由', email: 'c@example.com' },
    ['maps/' + me + '/shared/ddd']: { perm: 'view', derived: true, via: 'bbb', viaName: '見本 経由', email: 'd@example.com' },
    ['maps/' + me + '/shared/fff']: { perm: 'edit', derived: false, email: 'f@example.com' } };
  w.loadShareUserList(); await sleep(40);
  const tx = () => box.textContent;
  c('経由で編集できる人は「✏️ 🔗見本 経由経由・編集可」と出る', /c@example\.com\s*見本 経由経由・編集可・予定なし/.test(tx()), tx());
  c('経由で閲覧のみの人は今まで通り「👁 🔗…経由・予定なし」', /d@example\.com\s*見本 経由経由・予定なし/.test(tx()));
  const btn = [...box.querySelectorAll('div')].find((x) => x.textContent === '編集を止める');
  c('経由で編集できる人だけに「編集を止める」', !!btn && [...box.querySelectorAll('div')].filter((x) => x.textContent === '編集を止める').length === 1);
  w.confirm = () => true;
  btn.onclick(); await sleep(40);
  c('止めると perm=view・ownerLock=true を保存', DB['maps/' + me + '/shared/ccc'].perm === 'view' && DB['maps/' + me + '/shared/ccc'].ownerLock === true);
  c('止めた人は「編集は止めています」と「編集を許す」', /編集は止めています/.test(tx()) && [...box.querySelectorAll('div')].some((x) => x.textContent === '編集を許す'));
  [...box.querySelectorAll('div')].find((x) => x.textContent === '編集を許す').onclick(); await sleep(40);
  c('許すと perm=edit・ownerLock=false', DB['maps/' + me + '/shared/ccc'].perm === 'edit' && DB['maps/' + me + '/shared/ccc'].ownerLock === false);
  console.log('=== ③ 経由で編集する人（ccc の立場） ===');
  let sw = null; w.switchToOwner = (u, p) => { sw = [u, p]; };
  w._showSwitching = () => {}; w._hideSwitching = () => {};
  w.viewingOwnerUid = 'bbb';
  w._viewMerged = { owner: 'bbb', maps: [{ uid: 'aaa111', name: '見本 持ち主' }], data: {}, fail: {} };
  w.sharedOwners = [{ uid: 'bbb', perm: 'edit', name: '見本 経由' }];
  DB = { ['maps/aaa111/shared/' + me]: { perm: 'edit', derived: true, via: 'bbb', viaName: '見本 経由' } };
  w.mgNodeClick('MG_aaa111_m1'); await sleep(40);
  c('経由で編集可なら、持ち主の MAP に編集で切り替える', sw && sw[0] === 'aaa111' && sw[1] === 'edit', JSON.stringify(sw));
  const so = w.sharedOwners.find((x) => x.uid === 'aaa111');
  c('切り替える時、予定を見せない共有として持ち主を足す（名前は結合の名前）', so && so.scope === 'map' && so.derived === true && so.name === '見本 持ち主');
  c('開いたらそのメンバーの編集へ', w._pendingSharedEditId === 'm1');
  sw = null; toasts.length = 0;
  DB['maps/aaa111/shared/' + me] = { perm: 'view', derived: true, via: 'bbb', viaName: '見本 経由' };
  w.mgNodeClick('MG_aaa111_m1'); await sleep(40);
  c('経由で閲覧のみなら切り替えず、理由を出す', !sw && toasts.some((t) => /見本 経由さん経由の共有は閲覧のみ/.test(t)), toasts.join(' / '));
  sw = null;
  DB['maps/aaa111/shared/' + me] = { perm: 'edit', derived: true, via: 'bbb', ownerLock: true };
  w.mgNodeClick('MG_aaa111_m1'); await sleep(40);
  c('持ち主が止めていたら切り替えない', !sw);
  w.viewingOwnerUid = null;
});

#!/bin/bash
# 🎧 NAVIGATOR pod のテストをまとめて回す（エミュレータ：Auth・Firestore・Storage）
#   bash tools/test/pod/run.sh [e2e|storage|all]   既定は all
#   firebase-tools・@firebase/rules-unit-testing・firebase の場所を FBEMU に（無ければ ~/.cache/podemu に入れる）
set -u
cd "$(dirname "$0")/../../.."
FBEMU=${FBEMU:-$HOME/.cache/podemu}
if [ ! -x "$FBEMU/node_modules/.bin/firebase" ]; then
  mkdir -p "$FBEMU" && (cd "$FBEMU" && npm i --no-audit --no-fund firebase-tools@13 @firebase/rules-unit-testing@3 firebase@10 >/dev/null)
fi
CFG=firebase.emu.tmp.json   # firebase.json の storage は本番のデプロイ用（bucket を書いた形）でエミュレータが読めないので、別の設定を使う
echo '{"firestore":{"rules":"firestore.rules"},"storage":{"rules":"storage.rules"},"emulators":{"auth":{"port":9099},"firestore":{"port":8080},"storage":{"port":9199}}}' > $CFG
trap 'rm -f '$CFG EXIT
what=${1:-all}
cmd="true"
[ "$what" = storage ] || [ "$what" = all ] && cmd="$cmd && node tools/test/rules/pod1_storage.js"
[ "$what" = e2e ] || [ "$what" = all ] && cmd="$cmd && node tools/test/pod/pod_e2e.js"
NODE_PATH=$FBEMU/node_modules:$(npm root -g) "$FBEMU/node_modules/.bin/firebase" emulators:exec --config $CFG --only auth,firestore,storage --project demo-pod "$cmd" 2>&1 \
  | grep -E "PASS|FAIL|ALL PASS|pageerror|console\]|記録：|画面：|Error|  at " | grep -v "::1\|MOTD\|MetadataLookup"
exit ${PIPESTATUS[0]}

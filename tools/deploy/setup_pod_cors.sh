#!/bin/bash
# 🎧 NAVIGATOR pod の音声を「ログインした人だけが、アプリの中で」取れるようにする設定（オーナーが Cloud Shell で1回だけ）
#   bash ~/groove-map/tools/deploy/setup_pod_cors.sh
# やること：
#   音声を置く場所（Storage のバケット）に CORS を付ける。pod のページ（https://hktymc18.github.io）から、
#   ログインの証明書（Authorization）を付けて音声を読みに行けるようにする。
#   これが入ると、pod は人に渡せるダウンロード URL を使わず、端末の中だけの URL で音声を流す。
#   （入るまでは、pod は前の形＝ダウンロード URL で流すので、聞けなくなることはない）
# 何回実行しても大丈夫。データは消さない・ほかの設定は変えない。必要な権限：このプロジェクトの「オーナー」
set -euo pipefail
trap 'echo ""; echo "❌ 途中で止まりました（上のエラーを Claude に送ってください）"' ERR
PROJECT=hotlist-21865
BUCKET=hotlist-21865.firebasestorage.app
gcloud config set project $PROJECT >/dev/null
ME=$(gcloud config get-value account 2>/dev/null)
MYROLES=$(gcloud projects get-iam-policy $PROJECT --flatten="bindings[].members" --filter="bindings.members:user:$ME" --format="value(bindings.role)" | tr '\n' ' ')
if ! echo " $MYROLES " | grep -q " roles/owner "; then
  trap - ERR
  echo "❌ $ME はこのプロジェクトの「オーナー」ではないので、設定できません（オーナーが実行してください）"
  exit 1
fi
echo "▶ 音声を置く場所 gs://$BUCKET に CORS を付ける"
CORS=$(mktemp)
cat > "$CORS" <<'JSON'
[
  {
    "origin": ["https://hktymc18.github.io"],
    "method": ["GET", "HEAD"],
    "responseHeader": ["Authorization", "Content-Type", "Content-Length", "Range", "Accept-Ranges", "Content-Range"],
    "maxAgeSeconds": 3600
  }
]
JSON
gcloud storage buckets update gs://$BUCKET --cors-file="$CORS" >/dev/null
rm -f "$CORS"
echo "  付けた中身："
gcloud storage buckets describe gs://$BUCKET --format="json(cors_config)"
echo ""
echo "✅ 設定できました。Claude に「pod の CORS を設定した」と伝えてください"

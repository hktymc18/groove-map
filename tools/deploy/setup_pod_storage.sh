#!/bin/bash
# 🎧 NAVIGATOR pod の音声を置く Storage の、最初の1回だけの設定（オーナーが Cloud Shell で実行）
#   bash ~/groove-map/tools/deploy/setup_pod_storage.sh
# やること：
#   ① 音声を置く場所（Storage のバケット hotlist-21865.firebasestorage.app）があるか確かめる
#   ② Storage のルール（storage.rules）が Firestore（退会・聞ける人）を読めるように、Storage の係のアカウントに
#      役割 firebaserules.firestoreServiceAgent を付ける（自動デプロイは人に聞けないので、この役割を自分では付けない）
# 何回実行しても大丈夫。必要な権限：このプロジェクトの「オーナー」
set -euo pipefail
trap 'echo ""; echo "❌ 途中で止まりました（上のエラーを Claude に送ってください）"' ERR
PROJECT=hotlist-21865
BUCKET=hotlist-21865.firebasestorage.app
gcloud config set project $PROJECT >/dev/null
PN=$(gcloud projects describe $PROJECT --format='value(projectNumber)')
echo "▶ プロジェクト $PROJECT（番号 $PN）"
ME=$(gcloud config get-value account 2>/dev/null)
MYROLES=$(gcloud projects get-iam-policy $PROJECT --flatten="bindings[].members" --filter="bindings.members:user:$ME" --format="value(bindings.role)" | tr '\n' ' ')
if ! echo " $MYROLES " | grep -q " roles/owner "; then
  trap - ERR
  echo "❌ $ME はこのプロジェクトの「オーナー」ではないので、設定できません（オーナーが実行してください）"
  exit 1
fi
echo "▶ ① 音声を置く場所"
if ! gcloud storage buckets describe gs://$BUCKET --format='value(name)' >/dev/null 2>&1; then
  trap - ERR
  echo ""
  echo "⚠️ Storage がまだ使える状態になっていません。"
  echo "   Firebase コンソール（https://console.firebase.google.com/project/$PROJECT/storage）で"
  echo "   「始める」を押し、場所は us-central1（アメリカ。無料枠がある）を選んでから、もう一度このスクリプトを実行してください。"
  echo "   （ルールを聞かれたら「本番環境モード」でOK。あとで Claude のデプロイが storage.rules で上書きします）"
  exit 1
fi
echo "  gs://$BUCKET あり"
echo "▶ ② Storage のルールが Firestore を読めるようにする"
gcloud services enable firebasestorage.googleapis.com firebaserules.googleapis.com >/dev/null
SA=service-$PN@gcp-sa-firebasestorage.iam.gserviceaccount.com
gcloud beta services identity create --service=firebasestorage.googleapis.com --project=$PROJECT >/dev/null 2>&1 || true
gcloud projects add-iam-policy-binding $PROJECT --member="serviceAccount:$SA" --role=roles/firebaserules.firestoreServiceAgent --condition=None >/dev/null
echo "  $SA に roles/firebaserules.firestoreServiceAgent"
echo ""
echo "✅ 設定できました。Claude に「pod の設定をした」と伝えてください（ルールのデプロイを動かして確かめます）"

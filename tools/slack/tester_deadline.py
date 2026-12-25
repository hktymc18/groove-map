#!/usr/bin/env python3
"""ビューティテスター（Slack「SIの覇者」#ビューティテスター）の報告しめきりのアナウンス。

スケジュール実行（日本時間）から呼ぶ:
  pre1 … 18:30  1部のしめきり30分前（まだの人をメンション）
  dl1  … 19:00  1部のしめきり（集計＋まだの人をメンション）
  pre2 … 23:30  2部のしめきり30分前
  dl2  … 0:00   2部のしめきり（前の日の 19:00〜24:00 を集計）
  --dry を付けると投稿せずに文だけ出す。

報告＝チャネルの新しい投稿（スレッドの返信は数えない）で、【不具合】【要望】【質問】【問題なし】のどれかが入っているもの。
どの日・どの部の報告かは part_of() で決める：本文に「1部」「2部」（「一部」「二部」も）と書いてあればそれ。朝6時より前の投稿は前の日の分
（0時を過ぎて出した2部の報告が、次の日の1部に数えられないように）。書いていない時は 6:00〜19:00＝1部、19:00〜翌6:00＝2部。テスター＝チャネルのメンバーから運営とボットを除いた人。
Slack の鍵は環境の network secret（slack.com・Authorization: Bearer）がプロキシで入る。ここではダミーを送る。
"""
import json, sys, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

CH = 'C0CUGGM3QG0'
STAFF = {'U0C94E9B2JH', 'U0C93GY2FA7', 'U0CA45ADVU0', 'U0CTM16004V'}   # 運営（チャネルの持ち主・総括・エンジニア・監視役）は数えない
LAST_DAY = '2027-01-07'                                  # この日（の2部）までアナウンスする
TAGS = ['不具合', '要望', '質問', '問題なし']
JST = timezone(timedelta(hours=9))


def api(method, params=None, post=None):
    url = 'https://slack.com/api/' + method
    h = {'Authorization': 'Bearer xoxb-dummy'}
    if post is not None:
        req = urllib.request.Request(url, data=json.dumps(post).encode(), headers={**h, 'Content-Type': 'application/json; charset=utf-8'})
    else:
        req = urllib.request.Request(url + '?' + urllib.parse.urlencode(params or {}), headers=h)
    j = json.load(urllib.request.urlopen(req, timeout=30))
    if not j.get('ok'):
        raise SystemExit(method + ' error: ' + str(j.get('error')))
    return j


def testers():
    ids, cur = [], ''
    while True:
        j = api('conversations.members', {'channel': CH, 'limit': 200, 'cursor': cur})
        ids += j.get('members', [])
        cur = (j.get('response_metadata') or {}).get('next_cursor') or ''
        if not cur:
            break
    out = []
    for u in ids:
        if u in STAFF:
            continue
        x = api('users.info', {'user': u}).get('user', {})
        if x.get('is_bot') or x.get('deleted') or u == 'USLACKBOT':
            continue
        out.append(u)
    return out


def posts(t0, t1):
    msgs, cur = [], ''
    while True:
        j = api('conversations.history', {'channel': CH, 'oldest': t0.timestamp(), 'latest': t1.timestamp(), 'limit': 200, 'cursor': cur})
        msgs += j.get('messages', [])
        cur = (j.get('response_metadata') or {}).get('next_cursor') or ''
        if not cur:
            break
    return [m for m in msgs if not m.get('subtype') and not m.get('bot_id') and m.get('user')]


def kind_of(text):
    for t in TAGS:
        if '【' + t + '】' in (text or ''):
            return t
    return None


def part_of(m):
    """投稿 → (日付, 部)。"""
    t = datetime.fromtimestamp(float(m['ts']), JST)
    day = (t - timedelta(hours=6)).date()          # 朝6時より前は前の日の分
    txt = (m.get('text') or '').replace('一部', '1部').replace('二部', '2部').replace('１部', '1部').replace('２部', '2部')   # 漢数字・全角も
    if '1部' in txt and '2部' not in txt:
        return day, 1
    if '2部' in txt and '1部' not in txt:
        return day, 2
    return day, (1 if 6 <= t.hour < 19 else 2)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    dry = '--dry' in sys.argv
    k = args[0] if args else ''
    if k not in ('pre1', 'dl1', 'pre2', 'dl2'):
        raise SystemExit('usage: tester_deadline.py pre1|dl1|pre2|dl2 [--dry]')
    now = datetime.now(JST)
    day = (now - timedelta(hours=1)).date() if k == 'dl2' else now.date()   # 0:00 の集計は前の日の2部
    if day.isoformat() > LAST_DAY or day.isoformat() < '2026-12-20':
        print('期間外のため何もしません', day); return
    d0 = datetime(day.year, day.month, day.day, tzinfo=JST)
    part = 1 if k in ('pre1', 'dl1') else 2
    t0 = d0 + timedelta(hours=6)                                  # その日の分＝その日の 6:00〜次の日の 6:00 の投稿
    t1 = min(now, d0 + timedelta(hours=30))
    who = testers()
    done, cnt = set(), {t: 0 for t in TAGS}
    for m in posts(t0, t1):
        kd = kind_of(m.get('text'))
        if kd and m['user'] in who and part_of(m) == (day, part):
            done.add(m['user']); cnt[kd] += 1
    yet = [u for u in who if u not in done]
    dl = '19:00' if part == 1 else '24:00'
    men = ' '.join('<@' + u + '>' for u in yet)
    detail = '・'.join(t + str(cnt[t]) for t in TAGS if cnt[t])
    if k.startswith('pre'):
        head = '⏰ %d部の報告しめきりまで、あと30分です（%s）' % (part, dl)
        if yet:
            body = 'まだの方はご報告お願いします。\n' + men + '\n\n1行目は【不具合】【要望】【質問】【問題なし】のどれか。迷ったら【質問】でOKです。気になることがなかった時も【問題なし】を送ってください。'
        else:
            body = 'みなさん、もう報告がそろっています。ありがとうございます！'
    else:
        head = '📊 %d部の報告しめきり（%s）' % (part, dl)
        body = '報告：%d/%d人' % (len(done), len(who)) + ('（' + detail + '）' if detail else '')
        if yet:
            body += '\nまだの方はご報告お願いします。\n' + men
        else:
            body += '\n全員そろいました。ありがとうございます！'
        if part == 2:
            body += '\n\n今日もおつかれさまでした。'
    text = head + '\n' + body
    print(text)
    if not dry:
        api('chat.postMessage', post={'channel': CH, 'text': text})
        print('posted')


if __name__ == '__main__':
    main()

#!/usr/bin/env bash
# 混合打法的比賽（見 notes/mortal-hybrid.md）。可以中斷，用同一個指令接著跑。
#   bash scripts/riichi-lab/bench/hybrid.sh tune
#   bash scripts/riichi-lab/bench/hybrid.sh valid h2
# 環境變數：JOBS 同時幾個程序；SAVE 成績存到哪個資料夾
set -euo pipefail
cd "$(dirname "$0")/../../.."
STEP=$1
if [ "$STEP" = tune ]; then WHO="mortal h1 h2"; MATCHES=1200; else WHO="mortal $2"; MATCHES=4800; fi
for foe in majiang basic; do for who in $WHO; do
  case $who in mortal) a=mortal ;; h1) a=mix:call+threat+near+far ;; h2) a=hybrid ;; *) echo "不認得 $who" >&2; exit 1 ;; esac
  node scripts/riichi-lab/bench/arena.js --a "$a" --b "$foe" --matches "$MATCHES" --seed "mortal-hybrid-$STEP" --jobs "${JOBS:-4}" --save "${SAVE:-scripts/riichi-lab/bench/data}/hybrid-$who-$foe-$STEP.jsonl"
done; done

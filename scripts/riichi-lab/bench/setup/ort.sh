#!/usr/bin/env bash
# 選用：把 onnxruntime-node（MIT）裝到 repo 外，讓 search/ 量結果快約三倍。沒裝也能跑。只需要連得到 registry.npmjs.org。
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
DIR="${RIICHI_EXT:-$HERE/../../../../output/riichi-ext}/ort"
mkdir -p "$DIR" && cd "$DIR"
[ -f package.json ] || npm init -y >/dev/null
npm install --no-audit --no-fund --ignore-scripts onnxruntime-node@1.31.1
echo "好了：$DIR"

#!/usr/bin/env bash
# 一键: lint → mermaid 校验 → mdbook build。用法: build-and-check.sh <被分析仓库根> <book 目录>
set -euo pipefail
SRC=$1; BOOK=$2; D=$(cd "$(dirname "$0")" && pwd)
node "$D/lint-book.mjs" --src "$SRC" --book "$BOOK/src"
node "$D/validate-mermaid.mjs" "$BOOK/src"
OUT=$(cd "$BOOK" && mdbook build 2>&1); echo "$OUT"; if echo "$OUT" | grep -qE "WARN|ERROR"; then echo "mdbook build 有 WARN/ERROR" >&2; exit 1; fi
echo "OK: $BOOK/book"

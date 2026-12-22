#!/usr/bin/env bash
# 宝塔/Linux 定时备份脚本：数据库 + 动画资源
# 用法：bash cms-backend/scripts/backup.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$ROOT/cms-backend/backups"
mkdir -p "$OUT"
if command -v zip >/dev/null 2>&1; then
  FILE="$OUT/backup-$STAMP.zip"
  zip -rq "$FILE" "$ROOT/cms-backend/data" "$ROOT/web/assets"
else
  FILE="$OUT/backup-$STAMP.tar.gz"
  tar -czf "$FILE" -C "$ROOT" cms-backend/data web/assets
fi
# 仅保留最近 30 份
find "$OUT" -type f \( -name '*.zip' -o -name '*.tar.gz' \) -printf '%T@ %p\n' 2>/dev/null \
  | sort -rn | tail -n +31 | cut -d' ' -f2- | while read -r old; do rm -f "$old"; done
echo "$FILE"

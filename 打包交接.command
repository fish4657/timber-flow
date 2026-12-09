#!/bin/bash
# 双击打包《伐木工砍树》项目（排除 node_modules/dist），方便传到另一台电脑。
# 产物：项目根目录下「伐木工砍树_交接_时间戳.zip」

cd "$(dirname "$0")" || exit 1

STAMP=$(date +%Y%m%d_%H%M)
OUT="伐木工砍树_交接_${STAMP}.zip"

zip -r "$OUT" . \
  -x "*/node_modules/*" \
  -x "*/dist/*" \
  -x "*/.DS_Store" \
  -x "*.zip" \
  -x "*/.git/*"

echo ""
echo "✅ 已打包：$(pwd)/$OUT"
echo "把这个 zip 传到另一台电脑（U盘/飞书），解压后即可继续。"
echo ""

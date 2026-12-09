#!/bin/bash
# 双击启动《伐木工砍树》开发预览
# 首次运行会自动安装依赖（需联网，约 1 分钟），之后秒开。

set -e
cd "$(dirname "$0")/game" || { echo "找不到 game 目录"; exit 1; }

if [ ! -d node_modules ]; then
  echo "首次运行，正在安装依赖…"
  npm install
fi

echo "正在启动《伐木工砍树》预览，浏览器将自动打开…"
npm run dev -- --open

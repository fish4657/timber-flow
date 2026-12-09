#!/usr/bin/env bash
# 构建游戏并把产物发布到 gh-pages 分支（更新 GitHub Pages 在线预览）。
# 用法：在项目里跑  bash tools/deploy-pages.sh   或双击（mac）
set -e

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/game"

echo "==> 构建 game/ ..."
npm run build

echo "==> 发布到 gh-pages ..."
cd dist
rm -rf .git
git init -q -b gh-pages
git config user.name "${GIT_AUTHOR_NAME:-chen}"
git config user.email "${GIT_AUTHOR_EMAIL:-chen@local}"
git add -A
git commit -q -m "deploy: $(date '+%Y-%m-%d %H:%M')"
REMOTE="$(cd "$ROOT" && git remote get-url origin)"
git remote add origin "$REMOTE"
git config http.version HTTP/1.1
git push -f origin gh-pages

echo "==> 完成。稍等 30~60 秒，在线版即更新。"

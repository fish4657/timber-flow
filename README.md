# 伐木工砍树（Timber Flow）

> 休闲逻辑解谜游戏，**Colony Flow!** 的题材换皮（蚂蚁搬彩色方块 → 伐木工砍树盖木屋）。
> 个人学习/自用项目，非商用。

## 一句话
单指操作、无时间压力：点底部"伐木队卡片"，伐木工去砍对应颜色的树、扛回工地堆成小木屋，清空整幅"树木像素画"过关；同时提防 5 个槽位被"无树可砍"的队伍卡死。

## 技术栈
- **Phaser 3 + TypeScript + Vite**（纯前端，构建后是静态网页）
- 浏览器直接玩，支持 `?debug=1` 调试栏

## 快速开始（本地运行）
```bash
cd game
npm install        # 首次
npm run dev         # 启动开发服务器 → 浏览器打开 http://localhost:5173/
```
- 试玩地址：`http://localhost:5173/`
- 调试版：`http://localhost:5173/?debug=1`（底部出现跳关/加速/通关等按钮）
- 打包：`npm run build` → 产物在 `game/dist/`（纯静态，可任意托管）

## 在线预览（GitHub Pages）
- 仓库：`https://github.com/fish4657/timber-flow`
- 在线试玩：**`https://fish4657.github.io/timber-flow/`**
- 部署方式：把 `game/` 构建产物发布到 `gh-pages` 分支（`vite.config.ts` 用 `base:'./'` 适配子路径）。

### 改了代码后如何更新在线版
本地 `git push main` 只更新源码；**在线版要重新构建发布**，跑：
```bash
bash tools/deploy-pages.sh
```
（构建 `game/` → 推到 `gh-pages` 分支 → 30~60 秒后在线版自动更新。）

## 目录结构（进仓库的部分）
```
伐木工砍树/
├── README.md               本文件
├── CHANGELOG.md            操作日志（协作必看）
├── MEMORY.md               项目记忆（事实/决策/待办；F 表为演进记录）
├── docs/
│   ├── 功能与优化总览.md     ← “现在游戏实际是什么样”，先读这个
│   ├── 架构设计.md
│   ├── 状态.md
│   ├── 关卡格式.md
│   └── 美术* / 豆包*        美术协作与关键词
├── tools/                  关卡转换/切图脚本
├── game/                   ← 游戏工程
│   ├── src/                代码 + data/levels 里的 56 个关卡 JSON
│   ├── public/assets/      美术素材（sprite PNG）
│   ├── index.html / package.json / vite.config.ts / tsconfig.json
│   └── ...
└── .github/workflows/      GitHub Pages 自动部署
```

> ⚠️ 以下**不在仓库内**（`.gitignore` 排除，仅本机保留）：
> `assets/`（原版 APK/解密关卡/Unity bundle 等逆向原始资料，1.3G）、`docs/逆向笔记*`、`art-pack-doubao*`、`node_modules`、`dist`、`*.zip`、`.DS_Store`。

## 多电脑协作规范（重要）
每次动手前、改完之后按这个来：

1. **改之前**：`git pull`，并看一眼 `CHANGELOG.md`，知道别人改了什么
2. **改之后**：
   ```bash
   git add -A
   git commit -m "做了什么（写清楚）"
   git push
   ```
3. 提交信息要能让人看懂（例：`修复钥匙锁：挖通钥匙洞四周才解锁`）
4. push 需要能访问 GitHub（必要时开代理）；**push 失败先停下**，别反复重试

## 说明
- 关卡布局来源于对原版 Colony Flow 的学习式逆向（个人学习用途，不商用、不传播原素材）。
- 原版 APK / 解密中间产物**未入库**，仅本机保留。

## 关卡数据
- 游戏内导入 56 关：`level-0001~0050` + 抽样障碍关 `0169/0240/0462/0539/1403/1950`
- 每关 JSON 在 `game/src/data/levels/`

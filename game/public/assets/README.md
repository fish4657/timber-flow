# 素材目录（美术管线）

这里是所有美术/音频素材的统一存放处，跨机协作只跟「文件」打交道。

## 目录约定
```
public/assets/
├── sprites/           树木 / 伐木工 / 锯木厂 / 斧头 / 原木 等 PNG
├── audio/             音效 / BGM
└── manifest.json      素材清单（逻辑名 → 文件、尺寸、格式、状态）
```

## 工作流
1. **美术机** 按 `manifest.json` 里的清单产出 PNG（命名规范：`种类_名_vN.png`，如 `tree_pine_v2.png`）。
2. 通过 **U盘 / 飞书** 传回本机，先放到 `assets/inbox/`（待处理）。
3. **agent** 校验尺寸/格式 → 裁剪/打包 sprite 图集 → 移到 `sprites/` 并接入游戏。
4. 更新 `manifest.json` 状态，记一条变更。

## 命名规范
- 小写 + 下划线；版本号放末尾：`tree_pine_v2.png`
- 不覆盖已采用文件，新版本另存新名或放 `inbox/` 待替换。

## 状态
- `inbox/`：待处理（美术机刚传回）
- `sprites/`、`audio/`：已采用

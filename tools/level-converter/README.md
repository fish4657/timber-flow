# 关卡三件套 converter

把关卡在 **json / txt / png** 三种格式之间互转，供「逆向关卡 → 有画面感地读 → 二次编辑」用。

## 用法（零依赖，Node 18+）

```bash
# json → txt + png（看画面 + 拿到可编辑的字符画）
node convert.mjs <关卡.json>

# txt → json + png（改了字符画后，重新生成游戏数据 + 预览图）
node convert.mjs <关卡.txt>

# 指定输出目录
node convert.mjs <关卡.json> --out-dir ./out
```

## 三件套说明

| 文件 | 用途 |
|---|---|
| `*.json` | 游戏直接加载的关卡数据（`LevelData`） |
| `*.txt`  | 字符画网格，肉眼可读 + 直接编辑（每格一个数字，`0`=空） |
| `*.png`  | 视觉预览（每格一个彩色方块，带网格线） |

## txt 格式

```
# 伐木工砍树 关卡 txt 格式 v1
# name: 小树林
# id: 1
# rows: 6
# cols: 6
# artId: sample_forest
# entries: 5,0 5,5
# queue: 1x8 2x7
# palette: 1=#2e8b57 2=#c0392b
011100
111120
111220
012220
002200
000000
```

- `#` 开头是元数据行（`key: value`）
- 其余非空行 = 棋盘每一行，字符 `0-9` = 树种 id（`0`=空）
- `queue` 格式：`树种x数量`，空格分隔
- `entries` 格式：`行,列`，空格分隔
- `palette` 格式：`树种=#hex颜色`，空格分隔（txt 自带颜色，png 渲染不依赖外部文件）

## 编辑流程

1. 改 `*.txt` 里的数字（增删树、换树种）
2. 跑 `node convert.mjs <关卡.txt>` 重新生成 json + png
3. 看 png 确认画面，把 json 放回 `game/src/data/levels/` 即生效

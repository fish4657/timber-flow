#!/usr/bin/env python3
"""把伐木工人精灵图拆成「本体层 + 强调层（帽子/斧刃）」。
强调层识别规则：强红色（R 高、G 低、红绿差大），排除皮肤/棕色衣服/木柄。
输出：
  - lumberjack_body.png   本体（强调像素 → 透明）
  - lumberjack_accent.png 强调（强红像素 → 白色，其余透明）
"""
from PIL import Image
import os

SRC = os.path.join(os.path.dirname(__file__), '..', 'game', 'public', 'assets', 'sprites', 'lumberjack.png')
OUT_DIR = os.path.join(os.path.dirname(__file__), '..', 'game', 'public', 'assets', 'sprites')


def is_accent(r: int, g: int, b: int) -> bool:
    # 强红：亮度够、绿色低、红绿差大（帽檐/斧刃的红，排除肤色与棕色）
    return r >= 90 and g <= 75 and (r - g) >= 80


def main() -> None:
    im = Image.open(SRC).convert('RGBA')
    w, h = im.size
    px = im.load()
    body = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    accent = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    bp = body.load()
    ap = accent.load()
    n_accent = 0
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a <= 0:
                continue
            if is_accent(r, g, b):
                ap[x, y] = (255, 255, 255, a)
                n_accent += 1
            else:
                bp[x, y] = (r, g, b, a)
    body.save(os.path.join(OUT_DIR, 'lumberjack_body.png'))
    accent.save(os.path.join(OUT_DIR, 'lumberjack_accent.png'))
    print(f'强调像素数：{n_accent} / 总非透明像素（约），已写出 body + accent')


if __name__ == '__main__':
    main()

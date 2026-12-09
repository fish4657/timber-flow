import type { SpeciesDef } from './types';

/** HSL → 0xRRGGBB */
function hslToHex(h: number, s: number, l: number): number {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): number => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
    return Math.round(255 * c);
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

/** 生成一个物种的颜色（金角散布，保证相邻物种颜色差异大） */
function speciesColor(id: number): number {
  const hue = (id * 137.508) % 360; // 黄金角
  return hslToHex(hue, 0.62, 0.55);
}

/**
 * 原版 Colony Flow 的 39 色近似色板（ColorIndex 0~38）。
 * 来源：从 App Store 官方截图的彩色方块像素聚类提取（JPEG 压缩导致略有色偏，观感接近原版）。
 */
const COLONY_PALETTE = [
  0x8e0808, 0xab0900, 0x400b00, 0xb7481e, 0xca5508, 0x763d00, 0xbc9004, 0x736718,
  0x4a450b, 0xb4d246, 0x7ad801, 0x8cc357, 0x3c9305, 0x6eda35, 0x166300, 0x1f7626,
  0x36ac50, 0x006e2f, 0x32b176, 0x5ae2dc, 0x02b1d1, 0x009cc0, 0x097ca6, 0x15456f,
  0x005bc5, 0x3876d3, 0x2448b8, 0x162faa, 0x5850c8, 0x553294, 0x4d1e84, 0x24083f,
  0xb753c5, 0xd543db, 0x480c41, 0xbf4f93, 0xdf6588, 0xe01d41, 0xbf0003,
];

const SPECIES_COUNT = 50;

/** 树种注册表：前 39 个用原版近似色板，其余金角散布兜底 */
const registry: Record<number, SpeciesDef> = {};
for (let i = 1; i <= SPECIES_COUNT; i++) {
  const color = i <= COLONY_PALETTE.length ? COLONY_PALETTE[i - 1] : speciesColor(i);
  registry[i] = {
    id: i,
    name: `树种${i}`,
    color,
    treeKey: `tree_${i}`,
    iconKey: `icon_${i}`,
  };
}

export const speciesRegistry = registry;

export function getSpecies(id: number): SpeciesDef {
  const s = speciesRegistry[id];
  if (s) return s;
  // 兜底：超出 50 的动态生成
  return { id, name: `树种${id}`, color: speciesColor(id), treeKey: `tree_${id}`, iconKey: `icon_${id}` };
}

/**
 * M6 规则引擎 —— 纯函数：可达性（从底边 flood-fill）、寻路。
 * 模型：伐木工从棋盘「底边外部」进场（对应 Colony 的洞口在下方），
 * 底行同种树直接可达，向上经空格逐层暴露。
 */
import { EMPTY } from './constants';

export interface Point {
  row: number;
  col: number;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

/**
 * 计算「可达的同种树」（从底边外部 flood-fill，向上经空格扩展）。
 * 返回按距离排序（近的在前）。
 * @param blocked 不可清除的格子（"r,c"）集合（隐藏树 / 藤蔓阻挡 / 门），flood-fill 视作障碍跳过。
 */
export function reachableTrees(
  grid: number[][],
  rows: number,
  cols: number,
  species: number,
  blocked?: Set<string>,
): Point[] {
  const seenEmpty = new Set<string>();
  const seenTree = new Set<string>();
  const result: Point[] = [];
  const queue: Array<[number, number]> = [];

  // 底行：空格作为 flood-fill 种子；同种树直接可达（紧邻外部）
  for (let c = 0; c < cols; c++) {
    const r = rows - 1;
    const k = `${r},${c}`;
    if (blocked?.has(k)) continue;
    const v = grid[r][c];
    if (v === EMPTY) {
      if (!seenEmpty.has(k)) {
        seenEmpty.add(k);
        queue.push([r, c]);
      }
    } else if (v === species && !seenTree.has(k)) {
      seenTree.add(k);
      result.push({ row: r, col: c });
    }
  }

  let head = 0;
  while (head < queue.length) {
    const [r, c] = queue[head++];
    for (const [dr, dc] of DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const k = `${nr},${nc}`;
      if (blocked?.has(k)) continue;
      const v = grid[nr][nc];
      if (v === EMPTY) {
        if (!seenEmpty.has(k)) {
          seenEmpty.add(k);
          queue.push([nr, nc]);
        }
      } else if (v === species) {
        if (!seenTree.has(k)) {
          seenTree.add(k);
          result.push({ row: nr, col: nc });
        }
      }
    }
  }
  return result;
}

/**
 * 从底边到目标树的 4 邻接最短路径（只走空格，目标格视为可通行终点）。
 * 返回含起点与终点的坐标序列；不可达返回 null。
 */
export function findPath(
  grid: number[][],
  rows: number,
  cols: number,
  target: Point,
): Point[] | null {
  const parent = new Map<string, string>();
  const queue: Array<[number, number]> = [];

  // 种子：底行空格 + 底行目标格
  for (let c = 0; c < cols; c++) {
    const r = rows - 1;
    const isTarget = r === target.row && c === target.col;
    const k = `${r},${c}`;
    if (grid[r][c] === EMPTY || isTarget) {
      if (!parent.has(k)) {
        parent.set(k, '');
        queue.push([r, c]);
      }
    }
  }

  const targetKey = `${target.row},${target.col}`;
  let head = 0;
  while (head < queue.length) {
    const [r, c] = queue[head++];
    if (r === target.row && c === target.col) break;
    for (const [dr, dc] of DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const k = `${nr},${nc}`;
      if (parent.has(k)) continue;
      const isTarget = nr === target.row && nc === target.col;
      if (grid[nr][nc] !== EMPTY && !isTarget) continue;
      parent.set(k, `${r},${c}`);
      queue.push([nr, nc]);
    }
  }

  if (!parent.has(targetKey)) return null;

  const path: Point[] = [];
  let cur: string | null = targetKey;
  while (cur) {
    const [r, c] = cur.split(',').map(Number);
    path.push({ row: r, col: c });
    cur = parent.get(cur) || null;
  }
  path.reverse();
  return path;
}

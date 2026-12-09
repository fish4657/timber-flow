import type { LevelData } from './types';

const registry = new Map<number, LevelData>();

// 自动加载 data/levels/ 下所有 .json 关卡（逆向的 Colony 关卡放这里即可）
const modules = import.meta.glob('../data/levels/*.json', {
  eager: true,
}) as Record<string, { default: LevelData }>;

for (const path of Object.keys(modules)) {
  const level = modules[path].default;
  registry.set(level.id, level);
}

export function registerLevel(level: LevelData): void {
  registry.set(level.id, level);
}

export function loadLevel(id: number): LevelData {
  const lvl = registry.get(id);
  if (!lvl) throw new Error(`未找到关卡 id=${id}`);
  return lvl;
}

export function allLevelIds(): number[] {
  return [...registry.keys()].sort((a, b) => a - b);
}

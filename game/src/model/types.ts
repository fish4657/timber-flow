/**
 * M1 核心数据模型 —— 类型定义
 * 整个游戏的数据契约都集中在这里，后续模块（关卡、规则、渲染）都引用这里。
 */

/** 树种 id。0 = 空，>0 = 具体树种 */
export type SpeciesId = number;

/** 树种定义（配置表，M2 逆向关卡后填充真实值） */
export interface SpeciesDef {
  id: SpeciesId;
  name: string; // 松树 / 枫树 / 桦树 …
  color: number; // 主色 0xRRGGBB
  treeKey: string; // 树 sprite 纹理键（assets 里）
  iconKey: string; // 卡片小图标纹理键
}

/** 伐木队卡片：数字 = 队内伐木工数 = 最多砍树数 */
export interface CrewCard {
  species: SpeciesId;
  count: number;
}

/** 锯木厂入口（棋盘边缘格，伐木工从这里进场） */
export interface EntryPoint {
  row: number;
  col: number;
}

/** 关卡数据（一个关卡 = 一张树木像素画 + 一叠伐木队卡片） */
export interface LevelData {
  id: number;
  name: string;
  rows: number;
  cols: number;
  /** 棋盘：[row][col]，0=空，>0=树种 id */
  grid: SpeciesId[][];
  /**
   * 伐木队卡片队列：**列结构**。
   * 每个元素是一「列」（栈），front-first；只有每列的列首（index 0）可点，
   * 点掉后同列下一张顶上。
   */
  queue: CrewCard[][];
  /** 锯木厂入口（保留字段，可达性走底边） */
  entries: EntryPoint[];
  /** 通关解锁的像素画 id（收集册用） */
  artId: string;

  // —— 原版障碍物机制（可选，未实现机制的关卡这些字段缺省）——
  /** 隐藏的树（格子索引），初始被灌木遮住，砍掉相邻树后才暴露 */
  hiddenCells?: number[];
  /** 锁：锁住某张卡（伐木队），砍掉指定树后解锁 */
  locks?: LockDef[];
  /** 藤蔓阻挡：一组树被缠住，消除 requireCount 棵树后解除 */
  blockers?: BlockerDef[];
  /** 联动：一组伐木队联动（共享剩余数，一起出场） */
  linkedGroups?: LinkedGroupDef[];
  /** 饥饿门：需喂食（消除同色树）打开的门 */
  doors?: DoorDef[];
  /** 管道：颜色分段的管道方块 */
  pipes?: PipeDef[];
}

/** 钥匙锁：锁住某张卡；需把「钥匙洞」(pixelIds 区域的)周围的树砍光、挖出钥匙后解锁 */
export interface LockDef {
  /** 队列第几列（电梯） */
  elevatorId: number;
  /** 列内第几张卡（枪） */
  gunId: number;
  /** 钥匙空格区的格子索引（2×2 洞，画面里嵌在树中的空隙） */
  pixelIds: number[];
}

/** 藤蔓阻挡：一组树被缠住，消除 requireCount 棵树后解除 */
export interface BlockerDef {
  pixelIds: number[];
  requireCount: number;
}

/** 联动：一组伐木队联动 */
export interface LinkedGroupDef {
  members: { elevatorId: number; gunId: number }[];
}

/** 饥饿门 */
export interface DoorDef {
  pixelIds: number[];
}

/** 管道：颜色分段的管道方块 */
export interface PipeDef {
  positions: number[];
  /** 每段管道的颜色（species id） */
  colors: number[];
}

/** 槽位中的活跃伐木队 */
export interface ActiveCrew {
  species: number;
  /** 还需砍的树数（每砍一棵 -1，归零离槽） */
  remaining: number;
  /** 已派出、尚未砍完的工人数 */
  inFlight: number;
}

/** 游戏状态机 */
export type GameStatus = 'playing' | 'won' | 'lost';

import type { ActiveCrew, CrewCard, LevelData, GameStatus } from './types';
import { SLOT_COUNT } from './constants';
import { reachableTrees, type Point } from './rules';

/**
 * M1/M6 游戏会话：状态持有 + 规则（可达性、胜负、死锁）。
 *
 * 调度模型（v2）：
 * - 每个伐木工砍一棵树；`remaining` = 还需砍的树数。
 * - 伐木工只在「有可达树」时派出；没树砍就**等待**，树一旦暴露就自动恢复。
 * - `inFlight` 记录已派出未砍完的工人，避免重复派出超额工人。
 * - 队伍砍完 `remaining` 归零即离槽。
 */
export class GameSession {
  readonly level: LevelData;

  /** 棋盘：[row][col]，0=空，>0=树种 id */
  grid: number[][];

  /** 5 个槽位，null=空闲 */
  slots: (ActiveCrew | null)[];

  /** 伐木队卡片队列（列结构）：每列是一个 front-first 卡片栈，只有列首可点 */
  queue: CrewCard[][];

  status: GameStatus = 'playing';

  /** 已被派出工人「认领」、正在砍的树格（"r,c"），避免多个工人抢同一棵 */
  private reserved = new Set<string>();

  /** 仍处于「隐藏」状态的树（格子索引），砍掉相邻树后暴露 */
  private hidden = new Set<number>();

  /** 当前不可清除的格子（"r,c"）：隐藏树 / 藤蔓阻挡 / 门 */
  private blocked = new Set<string>();

  /** 藤蔓阻挡：每个 blocker 的剩余需消除数（降到 0 解除） */
  private blockerRemaining: number[] = [];

  /** 钥匙锁：region=钥匙空格区(2×2洞)格子, unlocked=是否已挖出钥匙 */
  private locks: { col: number; offset: number; region: number[]; unlocked: boolean }[] = [];

  /** 门/管道：整组格子，消除相邻树后整组解除（近似实现） */
  private groupObstacles: { cells: number[]; active: boolean }[] = [];

  /** 联动组：每组成员 {col, offset}，offset 随列首出列前移（近似：点击整组入槽） */
  private linkedGroups: { col: number; offset: number }[][] = [];

  /** 最近一次砍树暴露/解除的格子索引（渲染用，GameScene 读后清空） */
  lastRevealed: number[] = [];

  constructor(level: LevelData) {
    this.level = level;
    this.grid = level.grid.map((row) => [...row]);
    this.queue = level.queue.map((col) => [...col]);
    this.slots = new Array<ActiveCrew | null>(SLOT_COUNT).fill(null);
    // 障碍物初始化
    for (const idx of level.hiddenCells ?? []) {
      this.hidden.add(idx);
      this.blocked.add(`${Math.floor(idx / this.cols)},${idx % this.cols}`);
    }
    for (const b of level.blockers ?? []) {
      this.blockerRemaining.push(b.requireCount);
      for (const idx of b.pixelIds) {
        this.blocked.add(`${Math.floor(idx / this.cols)},${idx % this.cols}`);
      }
    }
    for (const lk of level.locks ?? []) {
      const region = lk.pixelIds;
      this.locks.push({ col: lk.elevatorId, offset: lk.gunId, region, unlocked: this.isKeyDug(region) });
    }
    for (const dr of level.doors ?? []) {
      this.groupObstacles.push({ cells: dr.pixelIds, active: true });
      for (const idx of dr.pixelIds) {
        this.blocked.add(`${Math.floor(idx / this.cols)},${idx % this.cols}`);
      }
    }
    for (const pp of level.pipes ?? []) {
      this.groupObstacles.push({ cells: pp.positions, active: true });
      for (const idx of pp.positions) {
        this.blocked.add(`${Math.floor(idx / this.cols)},${idx % this.cols}`);
      }
    }
    for (const lg of level.linkedGroups ?? []) {
      this.linkedGroups.push(lg.members.map((m) => ({ col: m.elevatorId, offset: m.gunId })));
    }
  }

  /** 某张卡（列 col 第 offset 张）所属的联动组索引，不属于返回 -1 */
  private linkedGroupIndex(col: number, offset: number): number {
    for (let i = 0; i < this.linkedGroups.length; i++) {
      for (const m of this.linkedGroups[i]) {
        if (m.col === col && m.offset === offset) return i;
      }
    }
    return -1;
  }

  /** 某张卡（列 col 的第 offset 张，从列首算起）是否被锁（钥匙未拿到）*/
  isCardLocked(col: number, offset: number): boolean {
    return this.locks.some((l) => !l.unlocked && l.col === col && l.offset === offset);
  }

  /** 供渲染：所有钥匙锁的钥匙洞格子与解锁状态 */
  getLockKeys(): { cells: number[]; unlocked: boolean }[] {
    return this.locks.map((l) => ({ cells: l.region, unlocked: l.unlocked }));
  }

  /** 钥匙洞是否已被"挖通"：洞四周(上下左右)的格子都已清空 */
  private isKeyDug(region: number[]): boolean {
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
    const regionSet = new Set(region);
    for (const idx of region) {
      const r = Math.floor(idx / this.cols);
      const c = idx % this.cols;
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= this.rows || nc < 0 || nc >= this.cols) continue;
        const nidx = nr * this.cols + nc;
        if (regionSet.has(nidx)) continue; // 洞内部跳过
        if (this.grid[nr][nc] !== 0) return false; // 洞边还有树 → 没挖通
      }
    }
    return true;
  }

  /** 某棵树当前是否隐藏（渲染用） */
  isHidden(idx: number): boolean {
    return this.hidden.has(idx);
  }

  /** 某棵树当前是否被藤蔓阻挡（渲染用） */
  isBlocked(idx: number): boolean {
    const k = `${Math.floor(idx / this.cols)},${idx % this.cols}`;
    return this.blocked.has(k) && !this.hidden.has(idx);
  }

  get rows(): number {
    return this.level.rows;
  }

  get cols(): number {
    return this.level.cols;
  }

  /** 剩余树总数 */
  get remainingTreeCount(): number {
    let n = 0;
    for (const row of this.grid) for (const v of row) if (v !== 0) n++;
    return n;
  }

  /** 该树种是否有可达（且未被认领）的树 */
  hasReachable(species: number): boolean {
    return this.nextTarget(species) !== null;
  }

  /** 最近的一棵可达、未被认领的同种树 */
  nextTarget(species: number): Point | null {
    const trees = reachableTrees(this.grid, this.rows, this.cols, species, this.blocked);
    for (const t of trees) {
      if (!this.reserved.has(`${t.row},${t.col}`)) return t;
    }
    return null;
  }

  /** 某列列首出列后，该列所有锁/联动的偏移前移一位 */
  private shiftOffsets(col: number): void {
    for (const l of this.locks) {
      if (l.col === col) l.offset--;
    }
    for (const g of this.linkedGroups) {
      for (const m of g) if (m.col === col) m.offset--;
    }
  }

  /** 点某列的列首卡片 → 入槽；列首出列后同列下一张顶上。联动组整组一起入槽 */
  activateCard(columnIndex: number): { ok: boolean; slotIndex?: number } {
    if (this.status !== 'playing') return { ok: false };
    const column = this.queue[columnIndex];
    if (!column || column.length === 0) return { ok: false };
    if (this.isCardLocked(columnIndex, 0)) return { ok: false };

    const lgIdx = this.linkedGroupIndex(columnIndex, 0);
    if (lgIdx >= 0) {
      // 联动组整组入槽：所有成员必须是列首，且槽位够
      const members = this.linkedGroups[lgIdx];
      for (const m of members) {
        if (m.offset !== 0) return { ok: false };
      }
      const emptyCount = this.slots.filter((s) => s === null).length;
      if (emptyCount < members.length) return { ok: false };
      // 按 col 从大到小出列（避免 splice 改变前列索引）
      const cols = [...new Set(members.map((m) => m.col))].sort((a, b) => b - a);
      let firstSlot = -1;
      for (const col of cols) {
        const colData = this.queue[col];
        if (!colData || colData.length === 0) continue;
        const card = colData.shift()!;
        if (colData.length === 0) this.queue.splice(col, 1);
        const slot = this.slots.findIndex((s) => s === null);
        this.slots[slot] = { species: card.species, remaining: card.count, inFlight: 0 };
        if (firstSlot < 0) firstSlot = slot;
        this.shiftOffsets(col);
      }
      return { ok: true, slotIndex: firstSlot };
    }

    const slot = this.slots.findIndex((s) => s === null);
    if (slot < 0) return { ok: false };
    const card = column.shift()!;
    if (column.length === 0) this.queue.splice(columnIndex, 1);
    this.shiftOffsets(columnIndex);
    this.slots[slot] = { species: card.species, remaining: card.count, inFlight: 0 };
    return { ok: true, slotIndex: slot };
  }

  /**
   * 尝试从某槽派一个工人。成功返回 { crew, target }，否则 null。
   * 派出即认领目标树（防止抢树）、inFlight+1。
   */
  tryAssign(slotIndex: number): { crew: ActiveCrew; target: Point } | null {
    const crew = this.slots[slotIndex];
    if (!crew) return null;
    if (crew.remaining - crew.inFlight <= 0) return null;
    const target = this.nextTarget(crew.species);
    if (!target) return null;
    crew.inFlight++;
    this.reserved.add(`${target.row},${target.col}`);
    return { crew, target };
  }

  /**
   * 工人到达目标、砍树结算。返回该队伍是否已砍完离槽。
   */
  resolveChop(crew: ActiveCrew, row: number, col: number): boolean {
    this.grid[row][col] = 0;
    this.reserved.delete(`${row},${col}`);
    crew.remaining--;
    crew.inFlight--;
    this.lastRevealed = [];
    this.revealNeighbors(row, col);
    this.tickBlockers();
    this.tickLocks();
    this.tickGroupObstacles(row, col);
    if (this.remainingTreeCount === 0) this.status = 'won';
    if (crew.remaining <= 0) {
      const idx = this.slots.indexOf(crew);
      if (idx >= 0) this.slots[idx] = null;
      return true;
    }
    return false;
  }

  /** 砍掉某棵树后，暴露其 4 邻接里仍隐藏的树 */
  private revealNeighbors(row: number, col: number): void {
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
    for (const [dr, dc] of dirs) {
      const nr = row + dr;
      const nc = col + dc;
      if (nr < 0 || nr >= this.rows || nc < 0 || nc >= this.cols) continue;
      const idx = nr * this.cols + nc;
      if (this.hidden.has(idx)) {
        this.hidden.delete(idx);
        this.blocked.delete(`${nr},${nc}`);
        this.lastRevealed.push(idx);
      }
    }
  }

  /** 门/管道：被砍树的相邻格若属于某组障碍，整组解除（近似实现） */
  private tickGroupObstacles(row: number, col: number): void {
    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
    for (const g of this.groupObstacles) {
      if (!g.active) continue;
      let adjacent = false;
      for (const idx of g.cells) {
        const r = Math.floor(idx / this.cols);
        const c = idx % this.cols;
        for (const [dr, dc] of dirs) {
          if (r + dr === row && c + dc === col) { adjacent = true; break; }
        }
        if (adjacent) break;
      }
      if (adjacent) {
        g.active = false;
        for (const idx of g.cells) {
          this.blocked.delete(`${Math.floor(idx / this.cols)},${idx % this.cols}`);
          if (this.grid[Math.floor(idx / this.cols)][idx % this.cols] !== 0) {
            this.lastRevealed.push(idx);
          }
        }
      }
    }
  }

  /** 每次砍树后检查：钥匙洞是否被挖通 → 解锁对应卡 */
  private tickLocks(): void {
    for (const l of this.locks) {
      if (!l.unlocked && this.isKeyDug(l.region)) l.unlocked = true;
    }
  }

  /** 每次砍树累计消除数，达到 requireCount 的藤蔓阻挡解除 */
  private tickBlockers(): void {
    for (let i = 0; i < this.blockerRemaining.length; i++) {
      if (this.blockerRemaining[i] <= 0) continue; // 已解除
      this.blockerRemaining[i]--;
      if (this.blockerRemaining[i] <= 0) {
        const b = this.level.blockers![i];
        for (const idx of b.pixelIds) {
          this.blocked.delete(`${Math.floor(idx / this.cols)},${idx % this.cols}`);
          if (this.grid[Math.floor(idx / this.cols)][idx % this.cols] !== 0) {
            this.lastRevealed.push(idx);
          }
        }
      }
    }
  }

  /** 死锁判定：无任何队伍在推进，且（槽满 或 无卡可打） */
  isDeadlocked(): boolean {
    if (this.status !== 'playing') return false;
    if (this.remainingTreeCount === 0) return false;

    const anyProgressing = this.slots.some((crew) => {
      if (!crew) return false;
      if (crew.inFlight > 0) return true;
      return crew.remaining - crew.inFlight > 0 && this.hasReachable(crew.species);
    });
    if (anyProgressing) return false;

    if (this.slots.every((s) => s !== null)) return true; // 槽满且无推进
    // 所有列首卡都被锁 → 无卡可点，且无推进 → 死锁
    if (this.queue.length > 0 && this.queue.every((_, i) => this.isCardLocked(i, 0))) return true;
    return this.queue.length === 0; // 无卡可打且无推进
  }

  /** 作弊：一键清空所有树，直接胜利（调试用） */
  cheatClear(): void {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.grid[r][c] !== 0) this.grid[r][c] = 0;
      }
    }
    this.hidden.clear();
    this.blocked.clear();
    this.status = 'won';
  }

  /** 增加一个待命槽位（道具「加槽位」用） */
  addSlot(): void {
    this.slots.push(null);
  }

  /**
   * 道具「挖开」：揭示最多 n 个隐藏树 / 解除阻挡格。
   * 返回被揭示/解除的格子索引数组（渲染用）。
   */
  revealSome(n: number): number[] {
    const out: number[] = [];
    // 先解隐藏树
    for (const idx of Array.from(this.hidden)) {
      if (out.length >= n) break;
      this.hidden.delete(idx);
      this.blocked.delete(`${Math.floor(idx / this.cols)},${idx % this.cols}`);
      out.push(idx);
    }
    // 再解阻挡（藤蔓/门等）
    for (const key of Array.from(this.blocked)) {
      if (out.length >= n) break;
      this.blocked.delete(key);
      const [r, c] = key.split(',').map(Number);
      out.push(r * this.cols + c);
    }
    this.lastRevealed.push(...out);
    return out;
  }

  /** 关卡统计（调试用） */
  getStats(): {
    grid: string;
    totalTrees: number;
    remaining: number;
    hidden: number;
    locks: number;
    blockers: number;
    doors: number;
    pipes: number;
    linked: number;
  } {
    let total = 0;
    for (const row of this.level.grid) for (const v of row) if (v !== 0) total++;
    return {
      grid: `${this.rows}×${this.cols}`,
      totalTrees: total,
      remaining: this.remainingTreeCount,
      hidden: this.hidden.size,
      locks: this.level.locks?.length ?? 0,
      blockers: this.level.blockers?.length ?? 0,
      doors: this.level.doors?.length ?? 0,
      pipes: this.level.pipes?.length ?? 0,
      linked: this.level.linkedGroups?.length ?? 0,
    };
  }
}

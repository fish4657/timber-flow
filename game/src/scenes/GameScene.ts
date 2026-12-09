import Phaser from 'phaser';
import { GameSession } from '../model/GameSession';
import { loadLevel, allLevelIds } from '../model/levelLoader';
import { getSpecies } from '../model/species';
import { findPath } from '../model/rules';
import { SLOT_COUNT, WORKER_DEPLOY_INTERVAL_MS, VERSION } from '../model/constants';

/** 伐木工移动速度：px / ms（基准，2x 时翻倍） */
const WORKER_SPEED = 0.22;

/** 单列最多显示几张卡（只露最近 3 行，更深的遮挡隐藏，作为解谜难度） */
const CARD_STACK_MAX_VISIBLE = 3;
/** 队列实际渲染的行数（多排几行铺到托盘下面，由底部托盘遮挡，露出永远是最上 3 行） */
const CARD_RENDER_MAX = 6;
/** 底部道具托盘深度（盖住队列方块，但低于飞行卡片 500） */
const TRAY_DEPTH = 400;

/** 每个伐木工每趟扛几根木头（一摞） */
const LOG_STACK_COUNT = 4;
/** 连珠炮飞行：相邻两根木头间隔（ms） */
const LOG_FIRE_INTERVAL = 60;
/** 木头飞向房子的最高弧度（px，按距离自适应并夹在此区间内） */
const LOG_ARC_MIN = 46;
const LOG_ARC_MAX = 128;

export default class GameScene extends Phaser.Scene {
  private session!: GameSession;
  private levelId = 1;

  private cellSize = 40;
  private boardOriginX = 0;
  private boardOriginY = 0;

  private cells: (Phaser.GameObjects.Image | null)[][] = [];
  private slotBoxes: Phaser.GameObjects.Graphics[] = [];
  private slotTexts: Phaser.GameObjects.Text[] = [];
  /** 各槽位中心坐标（工人出发位置） */
  private slotPositions: { x: number; y: number }[] = [];
  private remainingText: Phaser.GameObjects.Text | null = null;

  /** 工地（待建房子的空地）中心位置 */
  private siteX = 0;
  private siteY = 0;
  /** 纵向布局位置（由 computeLayout 计算） */
  private boardBottom = 0;
  private cabinBaseY = 0; // 小屋底边 / 工地中心
  private slotsY = 0;
  private queueY = 0;
  /** 小木屋（按进度从下往上显现） */
  private houseImg: Phaser.GameObjects.Image | null = null;
  private houseMaskG: Phaser.GameObjects.Graphics | null = null;
  private houseBaseY = 0;
  private houseW = 0;
  private houseH = 0;
  /** 最后一棵树已砍、但房子还没盖完（等最后一块砖头点亮再显示胜利） */
  private pendingWin = false;
  /** 当前还在「扛木头回工地 → 木头飞进房子」的搬运动画数 */
  private activeCarries = 0;
  /** 卡片正在飞向槽位、槽位暂不点亮（等卡片到达再显示）的槽位号 */
  private pendingSlots = new Set<number>();
  private cardGroup: Phaser.GameObjects.Container | null = null;
  private resultShown = false;

  private speedFactor = 1;

  /** 动态槽位数（道具「加槽位」会增加） */
  private slotCount = SLOT_COUNT;
  /** 道具状态（数量 / 是否锁定） */
  private boosters: Array<{ key: string; icon: string; label: string; count: number; locked: boolean }> = [];
  /** 道具数量角标文本（用于刷新） */
  private boosterBadge: Array<Phaser.GameObjects.Text | null> = [];
  /** 棋盘上的「钥匙」图标（keyCell 索引 → 图标） */
  private lockKeyIcons = new Map<number, Phaser.GameObjects.Text>();

  constructor() {
    super('GameScene');
  }

  init(data: { levelId?: number }): void {
    this.levelId = data.levelId ?? 1;
    this.resultShown = false; // 每关重置弹窗标志
    this.speedFactor = 1; // 每关重置速度
    this.pendingSlots.clear();
    this.activeCarries = 0;
    this.pendingWin = false;
    this.slotCount = SLOT_COUNT; // 每关重置槽位数
    this.boosterBadge = [];
    this.lockKeyIcons.clear();
    // 道具初始数量（每关重置）
    this.boosters = [
      { key: 'slot', icon: '＋', label: '加槽位', count: 1, locked: false },
      { key: 'shuffle', icon: '🔀', label: '洗牌', count: 3, locked: false },
      { key: 'dig', icon: '⛏', label: '挖开', count: 2, locked: false },
      { key: 'lock', icon: '🔒', label: 'Lv.16', count: 0, locked: true },
    ];
  }

  preload(): void {
    this.load.image('bg', 'assets/sprites/bg.png');
    this.load.image('tree', 'assets/sprites/tree.png');
    this.load.image('worker_walk', 'assets/sprites/worker_walk.png');
    this.load.image('worker_carry', 'assets/sprites/worker_carry.png');
    this.load.image('log', 'assets/sprites/log.png');
    this.load.image('site', 'assets/sprites/site.png');
    this.load.image('house', 'assets/sprites/house.png');
    this.load.image('lumberjack_body', 'assets/sprites/lumberjack_body.png');
    this.load.image('lumberjack_accent', 'assets/sprites/lumberjack_accent.png');
  }

  create(): void {
    const level = loadLevel(this.levelId);
    this.session = new GameSession(level);

    // 背景图（铺满，明亮森林）
    this.add
      .image(this.scale.width / 2, this.scale.height / 2, 'bg')
      .setDisplaySize(this.scale.width, this.scale.height);

    // 调试钩子（可选，供自动化验证/排查用）
    (window as unknown as Record<string, unknown>).__timberDebug = {
      getSession: () => this.session,
      tapCard: (i: number) => this.onCardTap(i),
      setSpeed: (f: number) => {
        this.speedFactor = f;
      },
      gotoLevel: (id: number) => this.scene.restart({ levelId: id }),
      getOverlay: () => this.resultShown,
      advance: (win: boolean) => this.onResultAction(win),
      getActiveCarries: () => this.activeCarries,
      getBoosters: () => ({ slotCount: this.slotCount, counts: this.boosters.map((b) => (b.locked ? -1 : b.count)) }),
    };

    this.computeLayout(level.rows, level.cols);
    this.buildBoard(level);
    this.buildLockKeys();
    this.buildSite();
    this.buildSlots();
    this.buildQueue();
    this.buildTray();
    this.buildHud(level);
    this.buildDebugBar();

    // 调度泵：周期性为各队伍派工人（没树就等待，暴露后自动恢复）
    this.time.addEvent({
      delay: WORKER_DEPLOY_INTERVAL_MS,
      loop: true,
      callback: () => this.pump(),
    });
  }

  /* ---------------- 布局 ---------------- */

  private computeLayout(rows: number, cols: number): void {
    const boardW = this.scale.width - 56; // 两侧留白，参考 Colony 的框内棋盘
    const boardH = 540; // 棋盘略缩，给下方「建造小屋」让出更多高度
    const s = Math.min(Math.floor(boardW / cols), Math.floor(boardH / rows), 60);
    this.cellSize = Math.max(s, 6);
    const bw = this.cellSize * cols;
    this.boardOriginX = (this.scale.width - bw) / 2;
    this.boardOriginY = 104;
    // 纵向布局：棋盘底 → 小屋基座 → 槽位 → 队列
    this.boardBottom = this.boardOriginY + this.cellSize * rows;
    this.cabinBaseY = this.boardBottom + 146; // 小屋底边/工地中心（给小屋向上生长留 ~146px）
    this.slotsY = this.cabinBaseY + 74;
    this.queueY = this.slotsY + 76; // 与槽位底部留出间隙，避免方块压到槽位
  }

  private cellToScreen(row: number, col: number): { x: number; y: number } {
    return {
      x: this.boardOriginX + col * this.cellSize + this.cellSize / 2,
      y: this.boardOriginY + row * this.cellSize + this.cellSize / 2,
    };
  }

  /* ---------------- 棋盘 ---------------- */

  private buildBoard(level: { rows: number; cols: number }): void {
    this.cells = [];
    for (let r = 0; r < level.rows; r++) {
      const row: (Phaser.GameObjects.Image | null)[] = [];
      for (let c = 0; c < level.cols; c++) row.push(null);
      this.cells.push(row);
    }
    // 棋盘外框（奶白圆角面板，参考 Colony）
    const pad = 16;
    const gx = this.boardOriginX - pad;
    const gy = this.boardOriginY - pad;
    const gw = this.cellSize * level.cols + pad * 2;
    const gh = this.boardBottom - this.boardOriginY + pad * 2;
    const frame = this.add.graphics();
    frame.fillStyle(0x000000, 0.12);
    frame.fillRoundedRect(gx + 4, gy + 6, gw, gh, 30); // 落影
    frame.fillStyle(0xeadfc6, 1);
    frame.fillRoundedRect(gx, gy, gw, gh, 30);
    frame.lineStyle(4, 0xd6c3a0, 1);
    frame.strokeRoundedRect(gx, gy, gw, gh, 30);
    frame.fillStyle(0xf7f2e6, 1);
    frame.fillRoundedRect(gx + 10, gy + 10, gw - 20, gh - 20, 20);
    // 依据会话网格创建树
    for (let r = 0; r < level.rows; r++) {
      for (let c = 0; c < level.cols; c++) this.updateCell(r, c);
    }
  }

  private updateCell(r: number, c: number): void {
    const v = this.session.grid[r][c];
    const existing = this.cells[r][c];
    if (v === 0) {
      if (existing) {
        existing.destroy();
        this.cells[r][c] = null;
      }
      return;
    }
    const { x, y } = this.cellToScreen(r, c);
    const color = this.lighten(getSpecies(v).color, 0.3); // 提亮，避免深色树发闷
    const idx = r * this.session.cols + c;
    const dim = this.session.isHidden(idx) || this.session.isBlocked(idx);
    if (existing) {
      existing.setTint(color).setAlpha(dim ? 0.32 : 1);
    } else {
      const size = this.cellSize * 1.0;
      const img = this.add
        .image(x, y, 'tree')
        .setDisplaySize(size, size)
        .setTint(color)
        .setAlpha(dim ? 0.32 : 1);
      this.cells[r][c] = img;
    }
  }

  /** 颜色向白色混合（提亮），f=0~1 */
  private lighten(color: number, f: number): number {
    const r = Math.round(((color >> 16) & 0xff) + (255 - ((color >> 16) & 0xff)) * f);
    const g = Math.round(((color >> 8) & 0xff) + (255 - ((color >> 8) & 0xff)) * f);
    const b = Math.round((color & 0xff) + (255 - (color & 0xff)) * f);
    return (r << 16) | (g << 8) | b;
  }

  /** 在棋盘上标出各把钥匙锁的「钥匙洞」🔑 */
  private buildLockKeys(): void {
    this.refreshLockKeys();
  }

  /** 重建钥匙图标：每把未解锁的锁，在其钥匙洞(空格区)中心画🔑 */
  private refreshLockKeys(): void {
    this.lockKeyIcons.forEach((t) => t.destroy());
    this.lockKeyIcons.clear();
    const keys = this.session.getLockKeys();
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k.unlocked || k.cells.length === 0) continue;
      let sx = 0;
      let sy = 0;
      for (const idx of k.cells) {
        const r = Math.floor(idx / this.session.cols);
        const c = idx % this.session.cols;
        const p = this.cellToScreen(r, c);
        sx += p.x;
        sy += p.y;
      }
      const t = this.add
        .text(sx / k.cells.length, sy / k.cells.length, '🔑', {
          fontSize: `${Math.max(12, Math.round(this.cellSize * 0.85))}px`,
        })
        .setOrigin(0.5)
        .setDepth(50);
      this.lockKeyIcons.set(i, t);
    }
  }

  /** 工地（待建空地）+ 小木屋（按进度从下往上"长出来"） */
  private buildSite(): void {
    this.siteX = this.boardOriginX + (this.cellSize * this.session.cols) / 2;
    this.siteY = this.cabinBaseY;

    // 工地地基（加大，给建造更多视觉空间）
    const siteW = Math.min(this.cellSize * 3.8, 182);
    const siteImg = this.add.image(this.siteX, this.siteY, 'site');
    const siteRatio = siteImg.height / siteImg.width;
    siteImg.setDisplaySize(siteW, siteW * siteRatio);
    const siteH = siteImg.displayHeight;

    // 小木屋：底部对齐地基，初始被遮住，随进度从下往上显现
    this.houseW = siteW * 1.0;
    this.houseImg = this.add.image(this.siteX, this.siteY, 'house');
    const houseRatio = this.houseImg.height / this.houseImg.width;
    this.houseH = this.houseW * houseRatio;
    this.houseBaseY = this.siteY + siteH * 0.12;
    this.houseImg
      .setDisplaySize(this.houseW, this.houseH)
      .setOrigin(0.5, 1)
      .setPosition(this.siteX, this.houseBaseY);

    this.houseMaskG = this.make.graphics({}, false);
    this.houseImg.setMask(this.houseMaskG.createGeometryMask());
    this.revealHouse(0);
  }

  /** 按进度从下往上显现小木屋（geometry mask 遮罩，0=全隐藏，1=全显现） */
  private revealHouse(progress: number): void {
    if (!this.houseMaskG) return;
    const h = this.houseH * Phaser.Math.Clamp(progress, 0, 1);
    this.houseMaskG.clear();
    this.houseMaskG.fillStyle(0xffffff, 1);
    if (h > 0) this.houseMaskG.fillRect(this.siteX - this.houseW / 2, this.houseBaseY - h, this.houseW, h);
  }

  /** 圆角盒子（Graphics），贴近原版 Colony 的盒子 UI */
  private makeRoundedBox(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill: number,
    fillAlpha: number,
    stroke: number,
    strokeWidth: number,
    strokeAlpha: number,
  ): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    g.fillStyle(fill, fillAlpha);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, r);
    g.lineStyle(strokeWidth, stroke, strokeAlpha);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, r);
    g.setPosition(x, y);
    return g;
  }

  /* ---------------- 软塑纹理（Canvas 渐变） ---------------- */

  /** 圆角矩形路径（canvas 用） */
  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /**
   * 「软塑方块」灰度渐变纹理：顶亮→底暗 + 顶部柔和高光 + 底部内阴影。
   * 灰度基底 + 运行时 setTint(color) 上色，一张纹理通吃所有颜色。
   */
  private getBlockTexture(w: number, h: number, radius: number): string {
    const key = `blk_${w}x${h}_r${radius}`;
    if (this.textures.exists(key)) return key;
    const scale = 2;
    const cw = w * scale;
    const ch = h * scale;
    const tex = this.textures.createCanvas(key, cw, ch);
    if (!tex) return key;
    const ctx = tex.getContext();
    ctx.save();
    this.roundRectPath(ctx, 0, 0, cw, ch, radius * scale);
    ctx.clip();
    const grad = ctx.createLinearGradient(0, 0, 0, ch);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, '#e6e6e6');
    grad.addColorStop(1, '#b4b4b4');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cw, ch);
    const hl = ctx.createRadialGradient(cw * 0.3, ch * 0.08, 0, cw * 0.3, ch * 0.08, cw * 0.6);
    hl.addColorStop(0, 'rgba(255,255,255,0.85)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hl;
    ctx.fillRect(0, 0, cw, ch);
    const bs = ctx.createLinearGradient(0, ch * 0.55, 0, ch);
    bs.addColorStop(0, 'rgba(0,0,0,0)');
    bs.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = bs;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
    tex.refresh();
    return key;
  }

  /** 「软塑木头」灰度胶囊纹理：横向渐变 + 顶部高光条 + 两端木纹 */
  private getLogTexture(w: number, h: number): string {
    const key = `log_${w}x${h}`;
    if (this.textures.exists(key)) return key;
    const scale = 2;
    const cw = w * scale;
    const ch = h * scale;
    const tex = this.textures.createCanvas(key, cw, ch);
    if (!tex) return key;
    const ctx = tex.getContext();
    ctx.save();
    this.roundRectPath(ctx, 0, 0, cw, ch, ch / 2);
    ctx.clip();
    const grad = ctx.createLinearGradient(0, 0, 0, ch);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.45, '#e2e2e2');
    grad.addColorStop(1, '#9a9a9a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(0, ch * 0.16, cw, ch * 0.16);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(0, 0, cw * 0.05, ch);
    ctx.fillRect(cw * 0.95, 0, cw * 0.05, ch);
    ctx.restore();
    tex.refresh();
    return key;
  }

  /* ---------------- 槽位 ---------------- */

  private buildSlots(): void {
    // 重建时先销毁旧槽位
    this.slotBoxes.forEach((b) => b.destroy());
    this.slotTexts.forEach((t) => t.destroy());
    this.slotBoxes = [];
    this.slotTexts = [];
    this.slotPositions = [];
    const slotW = 100;
    const slotH = 72;
    const gap = 12;
    const totalW = this.slotCount * slotW + (this.slotCount - 1) * gap;
    let x = (this.scale.width - totalW) / 2 + slotW / 2;
    const y = this.slotsY;

    for (let i = 0; i < this.slotCount; i++) {
      this.slotPositions.push({ x, y });
      const box = this.makeRoundedBox(x, y, slotW, slotH, 16, 0xffffff, 0.92, 0xd8c6a4, 3, 1);
      const t = this.add
        .text(x, y + 6, '', { fontSize: '26px', color: '#4a3b26', fontStyle: 'bold' })
        .setOrigin(0.5);
      this.slotBoxes.push(box);
      this.slotTexts.push(t);
      x += slotW + gap;
    }
    this.updateSlots();
  }

  private updateSlots(): void {
    const slotW = 100;
    const slotH = 72;
    const r = 16;
    for (let i = 0; i < this.slotCount; i++) {
      const crew = this.session.slots[i];
      const box = this.slotBoxes[i];
      const t = this.slotTexts[i];
      box.clear();
      // 卡片还在飞向槽位时，槽位保持空，等卡片到达再点亮
      if (crew && !this.pendingSlots.has(i)) {
        const col = getSpecies(crew.species).color;
        // 白色底 + 顶部一条树种色（标明颜色）+ 深色数字
        box.fillStyle(0xffffff, 1);
        box.fillRoundedRect(-slotW / 2, -slotH / 2, slotW, slotH, r);
        box.fillStyle(col, 1);
        box.fillRoundedRect(-slotW / 2, -slotH / 2, slotW, 16, { tl: r, tr: r, bl: 0, br: 0 });
        box.lineStyle(3, 0xd8c6a4, 1);
        box.strokeRoundedRect(-slotW / 2, -slotH / 2, slotW, slotH, r);
        const waiting =
          crew.inFlight === 0 &&
          crew.remaining > 0 &&
          !this.session.hasReachable(crew.species);
        t.setText(waiting ? `${crew.remaining}…` : `${crew.remaining}`);
      } else {
        box.fillStyle(0xffffff, 0.9);
        box.fillRoundedRect(-slotW / 2, -slotH / 2, slotW, slotH, r);
        box.lineStyle(3, 0xd8c6a4, 1);
        box.strokeRoundedRect(-slotW / 2, -slotH / 2, slotW, slotH, r);
        t.setText('');
      }
    }
  }

  /* ---------------- 卡片队列 ---------------- */

  /** 队列布局计算（buildQueue 与卡片飞行动画共用，保证坐标一致） */
  private queueLayout(): {
    cardW: number;
    cardH: number;
    gapX: number;
    gapY: number;
    perRow: number;
    startY: number;
    rowStartY: number[];
  } {
    // 方块与槽位同一套网格：卡宽=槽宽100、间距=槽间距12，5 列时逐列对齐槽位
    const cardW = 100;
    const cardH = 56;
    const gapX = 12;
    const gapY = 6;
    const maxW = this.scale.width - 16;
    const perRow = Math.max(1, Math.floor((maxW + gapX) / (cardW + gapX)));
    const startY = this.queueY;
    const columns = this.session.queue;
    const rowCount = Math.ceil(columns.length / perRow);
    const rowMaxDepth: number[] = [];
    for (let r = 0; r < rowCount; r++) {
      const slice = columns.slice(r * perRow, (r + 1) * perRow);
      rowMaxDepth.push(Math.max(1, ...slice.map((c) => c.length)));
    }
    const rowStartY: number[] = [];
    let ry = startY;
    for (let r = 0; r < rowCount; r++) {
      rowStartY.push(ry);
      // 该行最高的一列：只算可见的最近几行（更深的遮挡隐藏）
      const vis = Math.min(rowMaxDepth[r], CARD_STACK_MAX_VISIBLE);
      const colHeight = cardH + (vis - 1) * (cardH + gapY);
      ry += colHeight + 16;
    }
    return { cardW, cardH, gapX, gapY, perRow, startY, rowStartY };
  }

  /** 队列中某张卡（列 colIndex、深度 depth）的屏幕中心坐标 */
  private getCardScreenPos(colIndex: number, depth: number): { x: number; y: number } {
    const columns = this.session.queue;
    const { cardW, cardH, gapX, gapY, perRow, rowStartY } = this.queueLayout();
    const r = Math.floor(colIndex / perRow);
    const c = colIndex % perRow;
    const rowItems = Math.min(columns.length - r * perRow, perRow);
    const rowW = rowItems * cardW + (rowItems - 1) * gapX;
    const x = (this.scale.width - rowW) / 2 + c * (cardW + gapX) + cardW / 2;
    const y = rowStartY[r] + Math.min(depth, CARD_STACK_MAX_VISIBLE - 1) * (cardH + gapY);
    return { x, y };
  }

  /** 卡片从队列飞向对应槽位的动画（方块飞向槽位） */
  private flyCardToSlot(
    species: number,
    count: number,
    from: { x: number; y: number },
    slotIndex: number,
  ): void {
    const to = this.slotPositions[slotIndex];
    if (!to) {
      this.pendingSlots.delete(slotIndex);
      this.updateSlots();
      return;
    }
    const color = getSpecies(species).color;
    const depth = 500;
    const { cardW, cardH } = this.queueLayout();
    const box = this.add
      .image(from.x, from.y, this.getBlockTexture(cardW, cardH, 13))
      .setDisplaySize(cardW, cardH)
      .setTint(color)
      .setDepth(depth);
    const num = this.add
      .text(from.x, from.y, `${count}`, {
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#00000066',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(depth + 1);
    this.tweens.add({
      targets: [box, num],
      x: to.x,
      y: to.y,
      duration: 240,
      ease: 'Cubic.easeIn',
      onComplete: () => {
        box.destroy();
        num.destroy();
        // 卡片到达后，槽位才点亮
        this.pendingSlots.delete(slotIndex);
        this.updateSlots();
      },
    });
  }

  private buildQueue(): void {
    this.cardGroup?.destroy(true);
    const group = this.add.container(0, 0);
    group.setDepth(10); // 低于底部托盘(TRAY_DEPTH)，托盘可遮挡
    const columns = this.session.queue;
    const { cardW, cardH, gapX, gapY, perRow, startY, rowStartY } = this.queueLayout();

    columns.forEach((column, i) => {
      const r = Math.floor(i / perRow);
      const c = i % perRow;
      const rowItems = Math.min(columns.length - r * perRow, perRow);
      const rowW = rowItems * cardW + (rowItems - 1) * gapX;
      const x = (this.scale.width - rowW) / 2 + c * (cardW + gapX) + cardW / 2;
      const topY = rowStartY[r];

      // 多排几行铺到托盘下面（由底部托盘遮挡），实际露出的永远是最上 3 行
      const visibleDepth = Math.min(column.length, CARD_RENDER_MAX);
      for (let d = visibleDepth - 1; d >= 0; d--) {
        const card = column[d];
        const isFront = d === 0;
        const locked = this.session.isCardLocked(i, d);
        const cy = topY + d * (cardH + gapY);
        const color = getSpecies(card.species).color;
        const bg = this.add
          .image(x, cy, this.getBlockTexture(cardW, cardH, 14))
          .setDisplaySize(cardW, cardH)
          .setTint(locked ? 0x5a5a5a : color)
          .setAlpha(isFront ? 1 : 0.9);
        group.add(bg);
        const num = this.add
          .text(x, cy, `${card.count}`, {
            fontSize: '22px',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#00000066',
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setAlpha(isFront ? 1 : 0.9);
        group.add(num);
        if (locked) {
          group.add(this.add.text(x, cy - 14, '🔒', { fontSize: '16px' }).setOrigin(0.5).setDepth(1));
        }
        if (isFront && !locked) {
          bg.setInteractive({ useHandCursor: true });
          bg.on('pointerdown', () => this.onCardTap(i));
        }
      }
    });

    if (columns.length === 0) {
      const empty = this.add
        .text(this.scale.width / 2, startY, '（卡片已用完）', { fontSize: '22px', color: '#8890a0' })
        .setOrigin(0.5);
      group.add(empty);
    }

    this.cardGroup = group;
  }

  /* ---------------- 底部道具托盘（兼遮挡器） ---------------- */

  /**
   * 贴屏幕底的深蓝圆角道具托盘。它的上沿刚好盖住队列第 4 排及以后，
   * 保证无论屏幕多高，露出的永远是最上 3 排方块（Colony 同款遮挡机制）。
   */
  private buildTray(): void {
    const { cardH, gapY } = this.queueLayout();
    // 上沿 = 第 3 排（index 2）下方一点点
    const trayTop = this.queueY + 2 * (cardH + gapY) + cardH / 2 + 8;
    const W = this.scale.width;
    const H = this.scale.height;
    const margin = 10;
    const x0 = margin;
    const w = W - margin * 2;

    const g = this.add.graphics().setDepth(TRAY_DEPTH);
    // 面板主体（顶部圆角、底部延伸到屏外）
    g.fillStyle(0x3f52b0, 1);
    g.fillRoundedRect(x0, trayTop, w, H - trayTop + 60, 28);
    // 顶部高光边
    g.fillStyle(0x5c74dc, 1);
    g.fillRoundedRect(x0, trayTop, w, 12, { tl: 28, tr: 28, bl: 0, br: 0 });
    // 内层浅一点
    g.fillStyle(0x4a60c6, 1);
    g.fillRoundedRect(x0 + 8, trayTop + 14, w - 16, H - trayTop, 22);

    // 道具按钮（加槽位 / 洗牌 / 挖开 / 未解锁）
    const n = this.boosters.length;
    const btnR = 30;
    const cy = trayTop + 30 + btnR;
    const usable = w - 48;
    const step = n > 1 ? (usable - btnR * 2) / (n - 1) : 0;
    this.boosterBadge = [];
    for (let i = 0; i < n; i++) {
      const b = this.boosters[i];
      const bx = x0 + 24 + btnR + i * step;
      // 圆形底
      this.add
        .circle(bx, cy, btnR, b.locked ? 0xd8d0bd : 0xf4ecda)
        .setStrokeStyle(3, 0xffffff, 0.85)
        .setDepth(TRAY_DEPTH + 2);
      // 点击用 Zone（交互区稳定）
      const zone = this.add
        .zone(bx, cy, btnR * 2, btnR * 2)
        .setDepth(TRAY_DEPTH + 5)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerdown', () => this.onBoosterClick(i));
      // 图标
      this.add
        .text(bx, cy - (b.locked ? 4 : 2), b.icon, { fontSize: b.locked ? '22px' : '28px', color: '#3a2e1e' })
        .setOrigin(0.5)
        .setDepth(TRAY_DEPTH + 3);
      if (b.locked) {
        this.add
          .text(bx, cy + 18, b.label, { fontSize: '13px', color: '#6a5f48', fontStyle: 'bold' })
          .setOrigin(0.5)
          .setDepth(TRAY_DEPTH + 3);
        this.boosterBadge.push(null);
      } else {
        // 数量角标
        this.add
          .circle(bx + btnR * 0.82, cy + btnR * 0.82, 13, 0x63c132)
          .setStrokeStyle(2, 0xffffff, 1)
          .setDepth(TRAY_DEPTH + 3);
        const badge = this.add
          .text(bx + btnR * 0.82, cy + btnR * 0.82, `${b.count}`, {
            fontSize: '16px',
            color: '#ffffff',
            fontStyle: 'bold',
          })
          .setOrigin(0.5)
          .setDepth(TRAY_DEPTH + 4);
        this.boosterBadge.push(badge);
      }
    }
  }

  /** 点击道具：有数量就用，没数量就弹模拟广告领取；锁定则提示 */
  private onBoosterClick(i: number): void {
    const b = this.boosters[i];
    if (!b) return;
    if (b.locked) {
      this.toast('达到 Lv.16 解锁');
      return;
    }
    if (b.count <= 0) {
      this.showFakeAd(() => {
        b.count++;
        this.refreshBoosterBadges();
        this.toast(`获得 1 个「${b.label}」`);
      });
      return;
    }
    if (this.applyBooster(b.key)) {
      b.count--;
      this.refreshBoosterBadges();
    }
  }

  /** 应用道具效果，返回是否真的生效（未生效不扣数量） */
  private applyBooster(key: string): boolean {
    if (key === 'slot') {
      if (this.slotCount >= 6) {
        this.toast('槽位已满');
        return false;
      }
      this.slotCount++;
      this.session.addSlot();
      this.buildSlots();
      this.toast('增加 1 个槽位');
      return true;
    }
    if (key === 'shuffle') {
      Phaser.Utils.Array.Shuffle(this.session.queue);
      this.buildQueue();
      this.toast('已洗牌');
      return true;
    }
    if (key === 'dig') {
      const revealed = this.session.revealSome(4);
      if (revealed.length === 0) {
        this.toast('没有可挖的格子');
        return false;
      }
      for (const idx of revealed) {
        const r = Math.floor(idx / this.session.cols);
        const c = idx % this.session.cols;
        if (this.session.grid[r][c] !== 0) this.updateCell(r, c);
      }
      this.session.lastRevealed = [];
      this.toast(`挖开 ${revealed.length} 个格子`);
      return true;
    }
    return false;
  }

  /** 刷新道具数量角标 */
  private refreshBoosterBadges(): void {
    for (let i = 0; i < this.boosters.length; i++) {
      const t = this.boosterBadge[i];
      if (t) t.setText(`${this.boosters[i].count}`);
    }
  }

  /** 模拟广告弹窗（可立即关闭领取） */
  private showFakeAd(onClaim: () => void): void {
    const cx = this.scale.width / 2;
    const cy = this.scale.height / 2;
    const layer = this.add.container(0, 0).setDepth(2000);
    const overlay = this.add
      .rectangle(cx, cy, this.scale.width, this.scale.height, 0x000000, 0.72)
      .setInteractive();
    const panel = this.add.rectangle(cx, cy, 520, 620, 0x2a2f45).setStrokeStyle(4, 0x5c74dc);
    const title = this.add
      .text(cx, cy - 250, '模拟广告', { fontSize: '30px', color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5);
    const adBox = this.add.rectangle(cx, cy - 40, 420, 300, 0x11131f).setStrokeStyle(2, 0x444a66);
    const adTag = this.add
      .text(cx - 190, cy - 178, 'AD', { fontSize: '22px', color: '#ffd24a', fontStyle: 'bold' })
      .setOrigin(0, 0);
    const adText = this.add
      .text(cx, cy - 40, '广告播放中…', { fontSize: '24px', color: '#8a93b0' })
      .setOrigin(0.5);
    const btnBg = this.add.rectangle(cx, cy + 200, 340, 84, 0x63c132).setStrokeStyle(3, 0xffffff);
    const btnText = this.add
      .text(cx, cy + 200, '✕ 关闭并领取 +1', { fontSize: '26px', color: '#ffffff', fontStyle: 'bold' })
      .setOrigin(0.5);
    btnBg.setInteractive({ useHandCursor: true });
    btnBg.on('pointerdown', () => {
      layer.destroy(true);
      onClaim();
    });
    layer.add([overlay, panel, title, adBox, adTag, adText, btnBg, btnText]);
  }

  /** 轻提示（自动淡出） */
  private toast(msg: string): void {
    const t = this.add
      .text(this.scale.width / 2, this.scale.height * 0.42, msg, {
        fontSize: '22px',
        color: '#ffffff',
        fontStyle: 'bold',
        backgroundColor: '#000000aa',
        padding: { x: 16, y: 8 },
      })
      .setOrigin(0.5)
      .setDepth(3000);
    this.tweens.add({
      targets: t,
      alpha: 0,
      y: t.y - 30,
      duration: 900,
      delay: 600,
      onComplete: () => t.destroy(),
    });
  }

  /* ---------------- HUD ---------------- */

  private buildHud(level: { id: number; name: string }): void {
    // 标题（居中，深棕，参考 Colony）
    this.add
      .text(this.scale.width / 2, 24, `第 ${level.id} 关`, {
        fontSize: '36px',
        color: '#4a3b26',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0);

    this.remainingText = this.add
      .text(this.scale.width / 2, 68, `剩余 ${this.session.remainingTreeCount} 棵`, {
        fontSize: '18px',
        color: '#6b5a3e',
      })
      .setOrigin(0.5, 0);

    // 左侧重开按钮（圆角）
    const lbtn = this.makeRoundedBox(46, 42, 58, 58, 16, 0xffffff, 0.95, 0xd8c6a4, 3, 1);
    lbtn.setInteractive(new Phaser.Geom.Rectangle(-29, -29, 58, 58), Phaser.Geom.Rectangle.Contains);
    lbtn.on('pointerdown', () => this.scene.restart());
    this.add.text(46, 42, '↺', { fontSize: '30px', color: '#6b5a3e' }).setOrigin(0.5);

    // 右侧加速按钮（圆角）
    const spd = this.add
      .text(this.scale.width - 46, 42, `${this.speedFactor}x`, {
        fontSize: '26px',
        color: '#4a3b26',
        fontStyle: 'bold',
        backgroundColor: '#ffffff',
        padding: { x: 14, y: 10 },
      })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    spd.on('pointerdown', () => {
      this.speedFactor = this.speedFactor === 1 ? 2 : this.speedFactor === 2 ? 4 : 1;
      spd.setText(`${this.speedFactor}x`);
    });

    this.add.text(6, 4, VERSION, { fontSize: '12px', color: '#8a7a5e' }).setOrigin(0, 0);
  }

  /* ---------------- 开发者调试栏 ---------------- */

  /** 跳关 / 重开 / 加速 / 一键通关，便于试玩。点开时 URL 加 `?debug=1` 才显示 */
  private buildDebugBar(): void {
    if (new URLSearchParams(window.location.search).get('debug') !== '1') return;

    const ids = allLevelIds();
    const idx = ids.indexOf(this.levelId);
    const style: Phaser.Types.GameObjects.Text.TextStyle = {
      fontSize: '17px',
      color: '#ffffff',
      fontStyle: 'bold',
      backgroundColor: '#00000099',
      padding: { x: 10, y: 5 },
    };
    const bar = this.add.container(0, this.scale.height - 34).setDepth(1000);

    let x = 8;
    const addBtn = (label: string, fn: () => void): Phaser.GameObjects.Text => {
      const t = this.add.text(x, 0, label, style).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      t.on('pointerdown', fn);
      x += t.width + 10;
      bar.add(t);
      return t;
    };

    addBtn('◀', () => {
      if (idx > 0) this.scene.restart({ levelId: ids[idx - 1] });
    });
    const info = addBtn(`${this.levelId}/${ids.length}`, () => {});
    info.disableInteractive();
    addBtn('▶', () => {
      if (idx >= 0 && idx + 1 < ids.length) this.scene.restart({ levelId: ids[idx + 1] });
    });
    addBtn('跳转', () => {
      const n = window.prompt(`跳转到关卡号（当前 ${this.levelId}，已导入 ${ids.length} 关）`, String(this.levelId));
      if (n) {
        const num = parseInt(n, 10);
        if (!Number.isNaN(num)) this.scene.restart({ levelId: num });
      }
    });
    addBtn('重开', () => this.scene.restart());
    const spd = addBtn(`${this.speedFactor}x`, () => {
      this.speedFactor = this.speedFactor === 1 ? 2 : this.speedFactor === 2 ? 4 : 1;
      spd.setText(`${this.speedFactor}x`);
    });
    addBtn('通关', () => {
      const next = this.nextLevelId();
      this.scene.restart({ levelId: next ?? (ids[0] ?? 1) });
    });
    addBtn('统计', () => {
      const s = this.session.getStats();
      const lines = [
        `网格 ${s.grid} · 树 ${s.remaining}/${s.totalTrees}`,
        `隐藏树 ${s.hidden} · 锁 ${s.locks} · 藤蔓 ${s.blockers}`,
        `门 ${s.doors} · 管道 ${s.pipes} · 联动 ${s.linked}`,
      ].join('\n');
      window.alert(`第 ${this.levelId} 关\n${lines}`);
    });
    addBtn('清空', () => {
      this.session.cheatClear();
      for (let r = 0; r < this.session.rows; r++) {
        for (let c = 0; c < this.session.cols; c++) this.updateCell(r, c);
      }
      this.checkWinLose();
    });
  }

  /* ---------------- 交互 ---------------- */

  private onCardTap(columnIndex: number): void {
    if (this.session.status !== 'playing') return;
    // 捕获被点卡片的数据与屏幕位置（activateCard 会把它移出队列）
    const front = this.session.queue[columnIndex]?.[0];
    const from = front ? this.getCardScreenPos(columnIndex, 0) : null;
    const res = this.session.activateCard(columnIndex);
    if (!res.ok) return;

    this.buildQueue();
    if (res.slotIndex != null) this.pendingSlots.add(res.slotIndex); // 槽位先不点亮，等卡片飞到
    this.updateSlots();
    if (front && from && res.slotIndex != null) {
      this.flyCardToSlot(front.species, front.count, from, res.slotIndex);
    }
    this.checkWinLose();
  }

  /* ---------------- 伐木工出动 ---------------- */

  private pump(): void {
    if (this.session.status !== 'playing') return;
    for (let i = 0; i < this.slotCount; i++) {
      if (this.pendingSlots.has(i)) continue; // 卡片还在飞向槽位，先不派工人
      this.tryDispatch(i);
    }
  }

  private tryDispatch(slotIndex: number): void {
    const assigned = this.session.tryAssign(slotIndex);
    if (!assigned) return;
    const { crew, target } = assigned;
    this.sendWorker(slotIndex, crew.species, target, () => {
      this.session.resolveChop(crew, target.row, target.col);
      // 砍树动画：缩放 + 淡出，然后销毁
      const cell = this.cells[target.row][target.col];
      this.cells[target.row][target.col] = null;
      if (cell) {
        this.tweens.add({
          targets: cell,
          scaleX: 0.2,
          scaleY: 0.2,
          alpha: 0,
          duration: 160,
          onComplete: () => cell.destroy(),
        });
      }
      // 刷新本次暴露/解除的格子渲染
      for (const idx of this.session.lastRevealed) {
        const r = Math.floor(idx / this.session.cols);
        const c = idx % this.session.cols;
        if (this.session.grid[r][c] !== 0) this.updateCell(r, c);
      }
      this.session.lastRevealed = [];
      this.updateSlots();
      this.buildQueue(); // 锁可能解锁，刷新队列
      this.refreshLockKeys(); // 钥匙树可能被砍、锁解锁
      this.remainingText?.setText(`剩余 ${this.session.remainingTreeCount} 棵树`);
      if (this.session.status === 'won') {
        this.pendingWin = true; // 胜利延迟：等最后一根木头落地、房子盖完
      } else {
        this.checkWinLose(); // 死锁判定
      }
    });
  }

  private sendWorker(
    slotIndex: number,
    species: number,
    target: { row: number; col: number },
    onChop: () => void,
  ): void {
    const level = this.session.level;
    const path = findPath(this.session.grid, level.rows, level.cols, target);
    const color = getSpecies(species).color;

    const targetScreen = this.cellToScreen(target.row, target.col);
    // 出发位置：对应颜色的槽位中心
    const start = this.slotPositions[slotIndex] ?? {
      x: targetScreen.x,
      y: this.boardOriginY + this.cellSize * level.rows + 126,
    };
    // 送木头位置：挨着空地（正左/正右，按目标树所在侧选择）
    const side = target.col < level.cols / 2 ? -1 : 1;
    const dropOff = { x: this.siteX + side * 60, y: this.siteY };

    // 前往目标：槽位 → 底边路径 → 目标树
    const pathPts = path ? path.map((p) => this.cellToScreen(p.row, p.col)) : [targetScreen];
    const waypoints = [start, ...pathPts];

    // 伐木工 = 本体（不上色）+ 强调层（帽子/斧刃，按树种上色）
    const size = Math.max(16, this.cellSize * 0.85);
    const scale = size / 48;
    const body = this.add.image(0, 0, 'lumberjack_body').setScale(scale);
    const accent = this.add.image(0, 0, 'lumberjack_accent').setScale(scale).setTintFill(color);
    const worker = this.add.container(start.x, start.y, [body, accent]);

    const onArrive = () => {
      onChop();
      // 一摞木头在原树位置出现，伐木工扛着走回送木头点
      const stack = this.makeLogStack(targetScreen.x, targetScreen.y, color);
      this.activeCarries++;
      // 返回：目标 → 原路退回 → 送到空地旁
      const back = [...pathPts.slice().reverse(), dropOff];
      this.tweenPath(worker, back, 1, () => {
        worker.destroy();
        this.rapidFireLogs(stack);
      });
      // 每根木头保持相对堆叠偏移，跟着工人一起走回
      for (const it of stack) this.tweenPathOffset(it.log, back, it.ox, it.oy, () => {});
    };
    this.tweenPath(worker, waypoints, 1, onArrive);
  }

  /** 生成一摞木头（竖着摞，轻微左右错位更自然），返回带偏移的木头列表 */
  private makeLogStack(
    x: number,
    y: number,
    color: number,
  ): Array<{ log: Phaser.GameObjects.Image; ox: number; oy: number }> {
    const items: Array<{ log: Phaser.GameObjects.Image; ox: number; oy: number }> = [];
    for (let i = 0; i < LOG_STACK_COUNT; i++) {
      const ox = i % 2 === 0 ? -1 : 1;
      const oy = -i * 8;
      items.push({ log: this.makeLog(x + ox, y + oy, color), ox, oy });
    }
    return items;
  }

  /** 一根「软塑木头」：渐变胶囊纹理 + tint 按树种上色 */
  private makeLog(x: number, y: number, color: number): Phaser.GameObjects.Image {
    return this.add
      .image(x, y, this.getLogTexture(36, 14))
      .setDisplaySize(36, 14)
      .setTint(color);
  }

  /** 一摞木头连珠炮式、高弧度抛物线依次飞向房子 */
  private rapidFireLogs(
    stack: Array<{ log: Phaser.GameObjects.Image; ox: number; oy: number }>,
  ): void {
    const n = stack.length;
    let landed = 0;
    for (let i = 0; i < n; i++) {
      const it = stack[i];
      this.time.delayedCall(i * LOG_FIRE_INTERVAL, () => {
        this.flyLogArc(it.log, this.siteX, this.siteY, () => {
          landed++;
          if (landed === n) {
            // 一摞木头全部落地后，才结算一次（搬运计数 -1、房子进度刷新）
            this.activeCarries--;
            this.updateHouseProgress();
          }
        });
      });
    }
  }

  /** 单根木头：从当前位置沿高弧度抛物线飞向目标，落地销毁 */
  private flyLogArc(
    log: Phaser.GameObjects.Image,
    tx: number,
    ty: number,
    onDone: () => void,
  ): void {
    const sx = log.x;
    const sy = log.y;
    const dx = tx - sx;
    const dy = ty - sy;
    const dist = Math.hypot(dx, dy);
    const arc = Phaser.Math.Clamp(dist * 0.45, LOG_ARC_MIN, LOG_ARC_MAX);
    const dur = Phaser.Math.Clamp(dist * 0.9, 200, 460);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: dur,
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 0;
        // 抛物线：水平匀速、竖直先升后降（屏幕坐标 y 向下，故减去弧高）
        log.setPosition(sx + dx * t, sy + dy * t - arc * 4 * t * (1 - t));
        log.setAngle(Math.sin(t * Math.PI) * 40);
      },
      onComplete: () => {
        log.destroy();
        onDone();
      },
    });
  }

  /** 按「进度 = 已砍树 ÷ 总树数」等比点亮房子砖头 */
  private updateHouseProgress(): void {
    const total = this.session.getStats().totalTrees;
    const remaining = this.session.remainingTreeCount;
    const progress = total > 0 ? 1 - remaining / total : 1;
    // 小木屋随进度从下往上显现
    this.revealHouse(progress);
    // 房子盖满（进度到 1）且所有搬运动画都结束 → 短暂停顿再显示胜利
    if (this.pendingWin && progress >= 1 && this.activeCarries === 0) {
      this.pendingWin = false;
      this.time.delayedCall(450, () => this.checkWinLose());
    }
  }

  private tweenPath(
    sprite: Phaser.GameObjects.GameObject & { x: number; y: number },
    pts: Array<{ x: number; y: number }>,
    i: number,
    onDone: () => void,
  ): void {
    if (i >= pts.length) {
      onDone();
      return;
    }
    const prev = pts[i - 1];
    const p = pts[i];
    const dist = Math.hypot(p.x - prev.x, p.y - prev.y);
    const dur = Math.max(40, dist / (WORKER_SPEED * this.speedFactor));
    this.tweens.add({
      targets: sprite,
      x: p.x,
      y: p.y,
      duration: dur,
      onComplete: () => this.tweenPath(sprite, pts, i + 1, onDone),
    });
  }

  /** 沿路径移动，但每个路径点都加上固定偏移（让一摞木头保持相对堆叠形状） */
  private tweenPathOffset(
    sprite: Phaser.GameObjects.GameObject & { x: number; y: number },
    pts: Array<{ x: number; y: number }>,
    ox: number,
    oy: number,
    onDone: () => void,
  ): void {
    this.tweenPath(
      sprite,
      pts.map((p) => ({ x: p.x + ox, y: p.y + oy })),
      1,
      onDone,
    );
  }

  /* ---------------- 胜负 ---------------- */

  private checkWinLose(): void {
    if (this.resultShown) return;
    if (this.session.status === 'won') {
      this.showResult(true);
      return;
    }
    if (this.session.isDeadlocked()) {
      this.session.status = 'lost';
      this.showResult(false);
    }
  }

  private showResult(win: boolean): void {
    this.resultShown = true;
    const isLast = win && this.nextLevelId() === null;
    const cx = this.scale.width / 2;
    const cy = this.scale.height / 2;

    const dim = this.add.rectangle(cx, cy, this.scale.width, this.scale.height, 0x000000, 0.72);
    this.add
      .text(cx, cy - 80, win ? (isLast ? '全部通关！' : '过关！') : '卡死了', {
        fontSize: '72px',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    const btn = this.add
      .rectangle(cx, cy + 40, 260, 80, 0x2e8b57)
      .setStrokeStyle(2, 0xffffff, 0.7);
    this.add
      .text(cx, cy + 40, win ? (isLast ? '重新开始' : '下一关') : '重开', {
        fontSize: '30px',
        color: '#ffffff',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    // 按钮 + 整个遮罩都可点击推进（更稳，避免点不到）
    const advance = () => this.onResultAction(win);
    btn.setInteractive({ useHandCursor: true }).on('pointerdown', advance);
    dim.setInteractive().on('pointerdown', advance);
  }

  private onResultAction(win: boolean): void {
    if (win) {
      const next = this.nextLevelId();
      if (next !== null) {
        this.scene.restart({ levelId: next });
      } else {
        this.scene.restart({ levelId: allLevelIds()[0] ?? 1 });
      }
    } else {
      this.scene.restart();
    }
  }

  private nextLevelId(): number | null {
    const ids = allLevelIds();
    const idx = ids.indexOf(this.levelId);
    if (idx >= 0 && idx + 1 < ids.length) return ids[idx + 1];
    return null;
  }
}

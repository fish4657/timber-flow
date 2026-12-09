#!/usr/bin/env node
/**
 * 关卡三件套 converter：json ⇄ txt ⇄ png
 *
 * 用法：
 *   node convert.mjs <input.json>                 → 输出 <name>.txt + <name>.png
 *   node convert.mjs <input.txt>                  → 输出 <name>.json + <name>.png
 *   node convert.mjs <input.json> --out-dir <dir> → 指定输出目录
 *
 * 零依赖、跨平台（Node 18+）。PNG 编码器为纯 JS 手写，无原生依赖，
 * 换到另一台电脑也能直接跑。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));

/* ---------------- PNG 编码器（纯 JS，RGB 8bit，color type 2） ---------------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePNG(width, height, rgb) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  // [10..12] 压缩/滤波/隔行 = 0
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // 每行 filter = none
    rgb.copy(raw, y * stride + 1, y * width * 3, (y + 1) * width * 3);
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

/* ---------------- 调色板 ---------------- */

function loadPalette() {
  try {
    return JSON.parse(readFileSync(join(__dirname, 'palette.json'), 'utf8'));
  } catch {
    return {};
  }
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function hashColor(id) {
  const h = (id * 2654435761) >>> 0;
  return [h & 0xff, (h >> 8) & 0xff, (h >> 16) & 0xff];
}

function colorFor(palette, id) {
  const e = palette[String(id)];
  if (e && e.color) return hexToRgb(e.color);
  return hashColor(id);
}

/* ---------------- txt 编解码 ---------------- */

function toTxt(level, palette) {
  const lines = [];
  lines.push('# 伐木工砍树 关卡 txt 格式 v1');
  lines.push(`# name: ${level.name}`);
  lines.push(`# id: ${level.id}`);
  lines.push(`# rows: ${level.rows}`);
  lines.push(`# cols: ${level.cols}`);
  if (level.artId) lines.push(`# artId: ${level.artId}`);
  lines.push(`# entries: ${level.entries.map((e) => `${e.row},${e.col}`).join(' ')}`);
  lines.push(`# queue: ${level.queue.map((c) => `${c.species}x${c.count}`).join(' ')}`);
  const pal = Object.keys(palette)
    .map((id) => `${id}=${palette[id].color}`)
    .join(' ');
  if (pal) lines.push(`# palette: ${pal}`);
  for (const row of level.grid) lines.push(row.join(''));
  return lines.join('\n') + '\n';
}

function fromTxt(txt) {
  const lines = txt.split('\n');
  const meta = {};
  const gridRows = [];
  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith('#')) {
      const m = t.replace(/^#\s*/, '');
      const i = m.indexOf(':');
      if (i >= 0) meta[m.slice(0, i).trim()] = m.slice(i + 1).trim();
      continue;
    }
    gridRows.push(t);
  }
  const grid = gridRows.map((r) => r.split('').map((c) => parseInt(c, 10)));
  const rows = grid.length;
  const cols = grid[0] ? grid[0].length : 0;
  const queue = (meta.queue || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => {
      const [s, c] = p.split('x').map(Number);
      return { species: s, count: c };
    });
  const entries = (meta.entries || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => {
      const [r, c] = p.split(',').map(Number);
      return { row: r, col: c };
    });
  const palette = {};
  (meta.palette || '')
    .split(/\s+/)
    .filter(Boolean)
    .forEach((p) => {
      const [id, color] = p.split('=');
      palette[id] = { color };
    });
  return {
    id: Number(meta.id) || 0,
    name: meta.name || '未命名',
    rows,
    cols,
    grid,
    queue,
    entries,
    artId: meta.artId || '',
    _palette: palette,
  };
}

/* ---------------- 渲染 PNG ---------------- */

function renderPng(level, palette) {
  const cell = 20; // 每格像素
  const gap = 1; // 格间间隙（网格线感）
  const W = level.cols * cell;
  const H = level.rows * cell;
  const bg = [24, 32, 24];
  const line = [10, 12, 10];
  const rgb = Buffer.alloc(W * H * 3);
  const set = (x, y, c) => {
    const i = (y * W + x) * 3;
    rgb[i] = c[0];
    rgb[i + 1] = c[1];
    rgb[i + 2] = c[2];
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const r = Math.floor(y / cell);
      const c = Math.floor(x / cell);
      const inside = x % cell < cell - gap && y % cell < cell - gap;
      if (!inside) {
        set(x, y, line);
        continue;
      }
      const species = level.grid[r]?.[c] ?? 0;
      if (species === 0) set(x, y, bg);
      else set(x, y, colorFor(palette, species));
    }
  }
  return encodePNG(W, H, rgb);
}

/* ---------------- main ---------------- */

function main() {
  const args = process.argv.slice(2);
  let outDir = null;
  const inputs = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out-dir') outDir = args[++i];
    else inputs.push(args[i]);
  }
  const input = inputs[0];
  if (!input) {
    console.error('用法: node convert.mjs <input.json|input.txt> [--out-dir <dir>]');
    process.exit(1);
  }

  const ext = extname(input).toLowerCase();
  const dir = outDir || dirname(input);
  mkdirSync(dir, { recursive: true });
  const stem = basename(input, extname(input));

  if (ext === '.json') {
    const level = JSON.parse(readFileSync(input, 'utf8'));
    const palette = loadPalette();
    writeFileSync(join(dir, `${stem}.txt`), toTxt(level, palette));
    writeFileSync(join(dir, `${stem}.png`), renderPng(level, palette));
    console.log(`✅ ${stem}.txt / ${stem}.png 已生成（json → txt/png）`);
  } else if (ext === '.txt') {
    const level = fromTxt(readFileSync(input, 'utf8'));
    const palette = level._palette;
    delete level._palette;
    writeFileSync(join(dir, `${stem}.json`), JSON.stringify(level, null, 2));
    writeFileSync(join(dir, `${stem}.png`), renderPng(level, palette));
    console.log(`✅ ${stem}.json / ${stem}.png 已生成（txt → json/png）`);
  } else {
    console.error('仅支持 .json 或 .txt 输入');
    process.exit(1);
  }
}

main();

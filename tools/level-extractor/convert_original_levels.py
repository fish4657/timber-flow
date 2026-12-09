#!/usr/bin/env python3
"""把解密后的原版 Colony 关卡 JSON 转成本作 LevelData 格式。

原版格式（decrypted_levels/Level_N.json）:
  {LevelDifficulty, SizeX, SizeY, ColorData:[{ColorIndex,CubeDataIds}],
   MapElevatorData:[{GunDatas:[{BulletCount,ColorIndex,IsHidden}]}], ...}

本作格式（game/src/data/levels/level-NNNN.json）:
  {id, name, rows, cols, grid[[...]], queue[[{species,count}...]],
   entries:[{row,col}], artId}

用法:
  python3 convert_original_levels.py <输入目录> <输出目录> [--limit N]
"""
import sys, os, json, glob, re
from collections import Counter

def rotate_ccw(out):
    """把网格逆时针旋转 90°（原版坐标约定与本作显示差 90°，修正成正立图）。
    网格与所有像素索引（hiddenCells/locks/blockers/doors/pipes）同步旋转，行列互换。"""
    grid = out['grid']
    H = len(grid)
    W = len(grid[0]) if H else 0
    if H == 0 or W == 0:
        return out
    # 旧 (y=row, x=col) 索引 i=y*W+x → 新 (ry=W-1-x, rx=y)，新尺寸 rows=W, cols=H
    new = [[0] * H for _ in range(W)]
    for y in range(H):
        for x in range(W):
            new[W - 1 - x][y] = grid[y][x]

    def remap(i):
        y, x = divmod(i, W)
        return (W - 1 - x) * H + y

    out['grid'] = new
    out['rows'], out['cols'] = W, H
    if out.get('hiddenCells'):
        out['hiddenCells'] = [remap(i) for i in out['hiddenCells']]
    for key in ('locks', 'blockers', 'doors'):
        for it in out.get(key, []):
            if it.get('pixelIds'):
                it['pixelIds'] = [remap(i) for i in it['pixelIds']]
    for lk in out.get('locks', []):
        if lk.get('keyCell') is not None:
            lk['keyCell'] = remap(lk['keyCell'])
    for pp in out.get('pipes', []):
        if pp.get('positions'):
            pp['positions'] = [remap(i) for i in pp['positions']]
    out['entries'] = [{'row': W - 1, 'col': H // 2}]
    return out


def convert(level_num, d):
    sx, sy = d['SizeX'], d['SizeY']
    # 网格: CubeDataIds 是 row-major 索引 idx = y*sx + x
    grid = [[0] * sx for _ in range(sy)]
    for cd in d.get('ColorData', []):
        ci = cd['ColorIndex']
        for cid in cd.get('CubeDataIds', []):
            y, x = divmod(cid, sx)
            if 0 <= y < sy and 0 <= x < sx:
                grid[y][x] = ci + 1  # ColorIndex 0~24 → species 1~25
    # 队列: 每电梯一列，每枪一卡(列首=枪0)
    DEFAULT_LOCKED_COUNT = 12  # 原版锁卡数量为0占位；给真实数量以便解锁后能用
    queue = []
    for ev in d.get('MapElevatorData', []):
        col = []
        for g in ev.get('GunDatas', []):
            cnt = g['BulletCount']
            if cnt <= 0:
                cnt = DEFAULT_LOCKED_COUNT
            col.append({'species': g['ColorIndex'] + 1, 'count': cnt})
        if col:
            queue.append(col)
    out = {
        'id': level_num, 'name': f'第{level_num}关', 'rows': sy, 'cols': sx,
        'grid': grid, 'queue': queue,
        'entries': [{'row': sy - 1, 'col': sx // 2}], 'artId': f'colony_{level_num}',
    }
    # 障碍物机制
    hd = d.get('HiddenData', {})
    if hd.get('HiddenCubeDataIds'):
        out['hiddenCells'] = hd['HiddenCubeDataIds']
    if d.get('LockKeys'):
        # 钥匙锁：PixelIds 是画面里那个"钥匙空格区"（2x2 洞），四周被树包围。
        # 砍树版规则：把围绕这个洞的树砍掉、把钥匙挖出来 → 解锁对应卡。
        locks = []
        for lk in d['LockKeys']:
            pids = lk['PixelIds']
            if not pids:
                continue
            locks.append({'elevatorId': lk['LockPos']['ElevatorId'],
                          'gunId': lk['LockPos']['GunId'],
                          'pixelIds': pids})
        if locks:
            out['locks'] = locks
    if d.get('CookieBlockers'):
        out['blockers'] = [
            {'pixelIds': cb['PixelIds'], 'requireCount': cb['RequireCount']}
            for cb in d['CookieBlockers']
        ]
    if d.get('LinkedGuns'):
        out['linkedGroups'] = [
            {'members': [{'elevatorId': e['ElevatorId'], 'gunId': e['GunId']} for e in lg['Ids']]}
            for lg in d['LinkedGuns']
        ]
    if d.get('HungryDoors'):
        out['doors'] = [
            {'pixelIds': dr['PixelIds']} for dr in d['HungryDoors']
        ]
    if d.get('PixelPipeData'):
        out['pipes'] = [
            {'positions': pp['PipePositions'], 'colors': [c + 1 for c in pp['PipeColors']]}
            for pp in d['PixelPipeData']
        ]
    return rotate_ccw(out)

def main():
    indir = sys.argv[1] if len(sys.argv) > 1 else 'decrypted_levels'
    outdir = sys.argv[2] if len(sys.argv) > 2 else 'converted_levels'
    limit = None
    if '--limit' in sys.argv:
        limit = int(sys.argv[sys.argv.index('--limit') + 1])
    os.makedirs(outdir, exist_ok=True)

    files = sorted(glob.glob(os.path.join(indir, 'Level_*.json')),
                   key=lambda f: int(re.search(r'Level_(\d+)', f).group(1)))
    if limit:
        files = files[:limit]

    colors = Counter()
    n = 0
    for f in files:
        num = int(re.search(r'Level_(\d+)', f).group(1))
        d = json.load(open(f))
        ldata = convert(num, d)
        for cd in d.get('ColorData', []):
            colors[cd['ColorIndex']] += 1
        out = os.path.join(outdir, f'level-{num:04d}.json')
        json.dump(ldata, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
        n += 1
    print(f'完成，共转换 {n} 关 -> {outdir}/')
    print(f'出现的 ColorIndex (共 {len(colors)} 种): {sorted(colors.keys())}')

if __name__ == '__main__':
    main()

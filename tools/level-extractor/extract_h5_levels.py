#!/usr/bin/env python3
"""
从 Cocos H5 克隆（gamecolonyflow bundle）抽取全部关卡，转成本作 LevelData 格式。

用法：
  python3 extract_h5_levels.py <gamecolonyflow_config.json> <输出目录> [--limit N] [--base URL]

特性：
  - 失败重试 + 降并发（避免 SSL 握手超时/限流）
  - 原始 JSON 缓存到 <输出目录>/.raw_cache/，重跑不重复下载
"""
import sys, os, json, base64, re, gzip, time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = "https://app-566346.games.s3.yandex.net/566346/36c4hmor76yef2qh1t9yiiwnj4rieu1e/assets/gamecolonyflow/import"

def decompress(c):
    c = c.split('@')[0]
    h = c[:2] + base64.b64decode(c[2:]).hex()
    return f'{h[:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:]}'

def fetch(url, retries=4):
    last = None
    for i in range(retries):
        try:
            req = urllib.request.Request(url, headers={'Accept-Encoding': 'gzip', 'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=40) as r:
                data = r.read()
            if data[:2] == b'\x1f\x8b':
                data = gzip.decompress(data)
            return data
        except Exception as e:
            last = e
            time.sleep(1.5 * (i + 1))
    raise last

def find_level_obj(node):
    if isinstance(node, dict):
        if all(k in node for k in ('w', 'h', 'p', 'q')):
            return node
        for v in node.values():
            r = find_level_obj(v)
            if r: return r
    elif isinstance(node, list):
        for v in node:
            r = find_level_obj(v)
            if r: return r
    return None

def convert(level_num, obj, color_map):
    w, h = obj['w'], obj['h']
    p, q = obj['p'], obj['q']
    grid = [[(0 if p[r*w+c] == -1 else color_map[p[r*w+c]]) for c in range(w)] for r in range(h)]
    # q = [layer0(front/列首), layer1, layer2, ...]，转置成「列」结构
    # 每列 = front-first 的卡片栈
    ncols = len(q[0]) if q else 0
    columns = []
    for c in range(ncols):
        col = []
        for layer in q:
            if c < len(layer):
                col.append({'species': color_map[layer[c][0]], 'count': layer[c][1]})
        columns.append(col)
    return {
        'id': level_num, 'name': f'第{level_num}关', 'rows': h, 'cols': w,
        'grid': grid, 'queue': columns,
        'entries': [{'row': h - 1, 'col': w // 2}], 'artId': f'h5_{level_num}',
    }

def main():
    config_path, out_dir = sys.argv[1], sys.argv[2]
    limit = None
    if '--limit' in sys.argv:
        limit = int(sys.argv[sys.argv.index('--limit') + 1])
    os.makedirs(out_dir, exist_ok=True)
    cache_dir = os.path.join(out_dir, '.raw_cache')
    os.makedirs(cache_dir, exist_ok=True)

    d = json.load(open(config_path))
    uuids, paths = d['uuids'], d['paths']
    vi = d['versions']['import']
    hashmap = {vi[i]: vi[i+1] for i in range(0, len(vi), 2)}

    levels = {}
    for k, v in paths.items():
        m = re.match(r'data/normal/(\d+)$', v[0])
        if m:
            levels[int(m.group(1))] = int(k)
    print(f'共 {len(levels)} 关')

    # 构建 URL 列表
    urls = {}
    for lv, idx in levels.items():
        full = decompress(uuids[idx])
        h = hashmap.get(idx)
        urls[lv] = f'{BASE}/{full[:2]}/{full}.{h}.json'

    items = sorted(levels.items())
    if limit:
        items = items[:limit]

    # 下载 + 缓存
    def download(lv):
        cache_path = os.path.join(cache_dir, f'{lv}.json')
        if os.path.exists(cache_path):
            return lv, open(cache_path).read()
        data = fetch(urls[lv])
        with open(cache_path, 'w') as f:
            f.write(data.decode('utf-8'))
        return lv, data.decode('utf-8')

    print('下载关卡（含缓存，失败自动重试）...')
    raw = {}
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(download, lv): lv for lv, _ in items}
        done = 0
        for f in futs:
            lv, data = f.result()
            raw[lv] = data
            done += 1
            if done % 200 == 0:
                print(f'  {done}/{len(items)}')

    # 扫描颜色
    color_ids = set()
    for lv, data in raw.items():
        obj = find_level_obj(json.loads(data))
        if not obj:
            print(f'  警告：normal/{lv} 无 w/h/p/q')
            continue
        color_ids |= set(x for x in obj['p'] if x != -1)
        for g in obj['q']:
            for b in g:
                color_ids.add(b[0])
    color_map = {cid: i + 1 for i, cid in enumerate(sorted(color_ids))}
    print(f'颜色 id -> 物种映射（共 {len(color_map)} 色）: {color_map}')

    # 转换写文件
    n = 0
    for lv, data in sorted(raw.items()):
        obj = find_level_obj(json.loads(data))
        if not obj:
            continue
        ldata = convert(lv, obj, color_map)
        with open(os.path.join(out_dir, f'level-{lv:04d}.json'), 'w') as f:
            json.dump(ldata, f, ensure_ascii=False)
        n += 1
    print(f'完成，共写出 {n} 关 -> {out_dir}')
    json.dump(color_map, open(os.path.join(out_dir, '_palette_map.json'), 'w'), ensure_ascii=False, indent=2)

if __name__ == '__main__':
    main()

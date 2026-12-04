#!/usr/bin/env python3
"""
images.py — подготовка картинок сайта: ресайз в набор ширин, webp (+avif по флагу), без апскейла,
манифест с реальными размерами и готовым <img> для вставки.

  python3 images.py <файл|папка> [...] --out site/assets/img [--widths 640,1080,1600,2400] [--q 78] [--avif]
                     [--role hero|full|half|third|thumb]

--role задаёт, какую ширину окна картинка займёт на 1440 (нужно ×2 для retina):
  hero/full → 100vw (нужна ширина файла ≥ 2400, лучше 2880), half → 50vw (≥ 1440), third → 33vw (≥ 960), thumb → ≤ 400px (≥ 800)
Если исходник меньше нужного — предупреждение: не растягивай, уменьши окно картинки в вёрстке.

Выход: <out>/<имя>-<w>.webp, <out>/manifest.json, печать <img srcset> на каждый файл.
"""
import sys, os, json, argparse
from PIL import Image, ImageOps

ap = argparse.ArgumentParser()
ap.add_argument('inputs', nargs='+')
ap.add_argument('--out', default='site/assets/img')
ap.add_argument('--widths', default='640,1080,1600,2400')
ap.add_argument('--q', type=int, default=78)
ap.add_argument('--avif', action='store_true')
ap.add_argument('--role', default='half', choices=['hero', 'full', 'half', 'third', 'thumb'])
a = ap.parse_args()

NEED = {'hero': 2400, 'full': 2400, 'half': 1440, 'third': 960, 'thumb': 800}
SIZES = {'hero': '100vw', 'full': '100vw', 'half': '(min-width: 900px) 50vw, 100vw', 'third': '(min-width: 900px) 33vw, 100vw', 'thumb': '(min-width: 900px) 400px, 50vw'}
widths = sorted(int(w) for w in a.widths.split(','))
os.makedirs(a.out, exist_ok=True)
exts = ('.jpg', '.jpeg', '.png', '.webp', '.heic', '.tif', '.tiff', '.avif')
files = []
for i in a.inputs:
    if os.path.isdir(i):
        files += [os.path.join(i, f) for f in sorted(os.listdir(i)) if f.lower().endswith(exts)]
    elif i.lower().endswith(exts):
        files.append(i)

mpath = os.path.join(a.out, 'manifest.json')
manifest = json.load(open(mpath)) if os.path.exists(mpath) else {}
warn = []
for f in files:
    name = os.path.splitext(os.path.basename(f))[0].lower().replace(' ', '-')
    im = ImageOps.exif_transpose(Image.open(f))
    if im.mode not in ('RGB', 'RGBA'):
        im = im.convert('RGB')
    W, H = im.size
    use = [w for w in widths if w < W] + [W]  # без апскейла: последняя — исходная ширина
    use = sorted(set(min(w, W) for w in use))
    out = []
    for w in use:
        h = round(H * w / W)
        r = im.resize((w, h), Image.LANCZOS) if w != W else im
        p = os.path.join(a.out, f'{name}-{w}.webp')
        r.save(p, 'WEBP', quality=a.q, method=6)
        if a.avif:
            r.save(os.path.join(a.out, f'{name}-{w}.avif'), 'AVIF', quality=max(40, a.q - 20))
        out.append({'w': w, 'h': h, 'file': os.path.basename(p), 'kb': round(os.path.getsize(p) / 1024)})
    if W < NEED[a.role]:
        warn.append(f'{name}: исходник {W}px < {NEED[a.role]}px для роли {a.role} — будет мыло на retina. Возьми окно меньше (≤ {W // 2}px CSS) или другой кадр.')
    manifest[name] = {'src': f, 'width': W, 'height': H, 'role': a.role, 'variants': out}
    o = os.path.abspath(a.out).replace(os.sep, '/')
    base = '/' + o.split('/site/', 1)[1] if '/site/' in o else a.out  # URL от корня сайта (папка site/)
    srcset = ', '.join(f"{base}/{v['file']} {v['w']}w" for v in out)
    mid = out[min(1, len(out) - 1)]
    print(f'<img src="{base}/{mid["file"]}" srcset="{srcset}" sizes="{SIZES[a.role]}" width="{W}" height="{H}" alt="" loading="lazy" decoding="async">')

json.dump(manifest, open(mpath, 'w'), ensure_ascii=False, indent=1)
for w in warn:
    print('⚠', w, file=sys.stderr)
print(f'готово: {len(files)} файлов → {a.out} (manifest.json)', file=sys.stderr)

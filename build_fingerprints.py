#!/usr/bin/env python3
"""
UmaSpark 0-Token Visual Card Fingerprint Builder
Generates card_fingerprints.js (~275 KB raw, ~150 KB gzipped) containing compact
12x12 inner-portrait RGB fingerprints for all 472 TW support cards so the browser
can identify cards & limit breaks from phone/PC screenshots 100% offline with 0 AI tokens.
"""
import base64
import json
import os
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from io import BytesIO
import numpy as np
from PIL import Image

PROJECT_DIR = os.path.dirname(os.path.abspath(__file__))
BUNDLE_PATH = os.path.join(PROJECT_DIR, "data_bundle.js")
OUT_JS_PATH = os.path.join(PROJECT_DIR, "card_fingerprints.js")

# Default cache directory (can pass --cache-dir on CLI)
DEFAULT_CACHE = r"C:\Users\andy5\AppData\Roaming\orca\agy-sessions\ea648630eb4e16950332aaa19569eaaa\brain\2596a654-a8d4-469c-9490-e66ac42889ea\scratch\card_art"

GRID = 12
CROP_BOX = (0.08, 0.16, 0.92, 0.72)  # Occlusion-free inner portrait (avoids SSR/type/LB/Lv overlays)

TYPE_TO_CODE = {
    "速度": 0,
    "持久力": 1,
    "力量": 2,
    "意志力": 3,
    "智力": 4,
    "友人": 5,
    "團隊": 6,
}

RARITY_TO_CODE = {"R": 0, "SR": 1, "SSR": 2}


def load_cards():
    text = open(BUNDLE_PATH, "r", encoding="utf-8").read()
    m = re.search(r"window\.UMA_RAW_DATA\s*=\s*(\{.*\})\s*;", text, re.S)
    if not m:
        raise RuntimeError("Could not parse window.UMA_RAW_DATA from data_bundle.js")
    return json.loads(m.group(1))["cards"]


def ensure_art(card, cache_dir):
    cid = str(card["id"])
    dst = os.path.join(cache_dir, f"{cid}.png")
    if os.path.exists(dst) and os.path.getsize(dst) > 500:
        return dst
    os.makedirs(cache_dir, exist_ok=True)
    for url in (
        f"https://gametora.com/images/umamusume/supports/tex_support_card_{cid}.png",
        f"https://gametora.com/images/umamusume/supports/support_card_s_{cid}.png",
    ):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            raw = urllib.request.urlopen(req, timeout=15).read()
            im = Image.open(BytesIO(raw)).convert("RGBA")
            im.resize((120, 160), Image.Resampling.LANCZOS).save(dst, "PNG", optimize=True)
            return dst
        except Exception:
            continue
    raise RuntimeError(f"Failed to download card artwork for {cid}")


def extract_12x12(img_path):
    im = Image.open(img_path).convert("RGBA")
    bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
    rgb = Image.alpha_composite(bg, im).convert("RGB")
    w, h = rgb.size
    x0, y0, x1, y1 = CROP_BOX
    crop = rgb.crop((int(round(w * x0)), int(round(h * y0)), int(round(w * x1)), int(round(h * y1))))
    small = crop.resize((GRID, GRID), Image.Resampling.BILINEAR)
    return np.array(small, dtype=np.uint8)


def audit_pairwise(ids, raw12, cards_by_id):
    f = raw12.astype(np.float32)
    rgb = f.reshape(len(ids), -1)
    rgb = rgb - rgb.mean(axis=1, keepdims=True)
    rgb = rgb / (np.linalg.norm(rgb, axis=1, keepdims=True) + 1e-6)
    gray = 0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2]
    dx = gray[:, 1:-1, 2:] - gray[:, 1:-1, :-2]
    dy = gray[:, 2:, 1:-1] - gray[:, :-2, 1:-1]
    g = np.concatenate([dx.reshape(len(ids), -1), dy.reshape(len(ids), -1)], axis=1)
    g = g - g.mean(axis=1, keepdims=True)
    g = g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-6)
    sim = 0.68 * (rgb @ rgb.T) + 0.32 * (g @ g.T)
    np.fill_diagonal(sim, -1.0)
    max_per_card = sim.max(axis=1)
    arg_per_card = sim.argmax(axis=1)
    worst = np.argsort(max_per_card)[::-1][:8]
    print(f"Pairwise separation audit across {len(ids)} cards:")
    print(f"  median max-competitor sim = {float(np.median(max_per_card)):.3f}, p95 = {float(np.percentile(max_per_card, 95)):.3f}, max = {float(max_per_card.max()):.3f}")
    print("  Top 8 closest pairs:")
    for i in worst:
        j = int(arg_per_card[i])
        ci, cj = cards_by_id[ids[i]], cards_by_id[ids[j]]
        print(f"    sim={max_per_card[i]:.3f}: {ids[i]} {ci['name']}({ci['rarity']}/{ci['type']}) <-> {ids[j]} {cj['name']}({cj['rarity']}/{cj['type']})")


def main():
    cache_dir = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_CACHE
    cards = load_cards()
    cards_by_id = {str(c["id"]): c for c in cards}

    paths = {}
    with ThreadPoolExecutor(max_workers=12) as ex:
        futs = {ex.submit(ensure_art, c, cache_dir): str(c["id"]) for c in cards}
        for fut in as_completed(futs):
            cid = futs[fut]
            paths[cid] = fut.result()

    ids = []
    types = []
    rarities = []
    arrs = []
    for c in cards:
        cid = str(c["id"])
        ids.append(cid)
        types.append(TYPE_TO_CODE.get(c["type"], 0))
        rarities.append(RARITY_TO_CODE.get(c["rarity"], 2))
        arrs.append(extract_12x12(paths[cid]))

    raw12 = np.stack(arrs)  # (N, 12, 12, 3) uint8
    audit_pairwise(ids, raw12, cards_by_id)

    b64 = base64.b64encode(raw12.tobytes()).decode("ascii")
    payload = {
        "v": 1,
        "grid": GRID,
        "crop": list(CROP_BOX),
        "ids": ids,
        "types": types,
        "rarities": rarities,
        "rgbB64": b64,
    }
    js = "// Auto-generated by build_fingerprints.py — 0-Token Offline Visual Card Fingerprints\n"
    js += "window.UMA_CARD_FINGERPRINTS = " + json.dumps(payload, separators=(",", ":")) + ";\n"
    with open(OUT_JS_PATH, "w", encoding="utf-8") as f:
        f.write(js)
    print(f"Wrote {OUT_JS_PATH} ({len(js) / 1024:.1f} KB, {len(ids)} cards)")


if __name__ == "__main__":
    main()

"""Fetch the CC0 textures listed below from Poly Haven into assets/textures/.

  python tools/fetch_textures.py --plan   show files and total size only
  python tools/fetch_textures.py          download, verify checksums, write manifest.json

Only polyhaven.com and polyhaven.org over HTTPS are contacted. Every file is checked against the
published MD5 and must be a JPEG. Files already present with the right checksum are kept.
"""
import hashlib
import json
import os
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(ROOT, "assets", "textures")
RES = "2k"
CAP_MB = 300
HOSTS = {"api.polyhaven.com", "dl.polyhaven.org"}
AGENT = {"User-Agent": "texture-fetch/1.0"}

# id -> materials it is meant for
WANT = {
    "rough_block_wall": ["basaltBlock"],
    "dark_rock": ["basaltBlock", "rubble"],
    "seaworn_stone_tiles": ["basaltFloor"],
    "monastery_stone_floor": ["basaltFloor"],
    "cracked_concrete": ["wetConcrete"],
    "concrete_wall_003": ["wetConcrete"],
    "concrete_debris": ["rubble"],
    "rust_coarse_01": ["blackIron"],
    "rusty_metal_02": ["blackIron"],
    "metal_plate": ["rivetPlate", "suitPlate"],
    "metal_plate_02": ["rivetPlate"],
    "green_metal_rust": ["verdigrisCopper"],
    "blue_metal_plate": ["paintedSteel"],
    "rusty_painted_metal": ["paintedSteel"],
    "worn_corrugated_iron": ["roofSheet"],
    "denmin_fabric_02": ["canvas"],
    "brown_leather": ["gloves", "straps"],
    "rubberized_track": ["rubber"],
    "dark_wooden_planks": ["charredWood"],
}
# our file name -> names the API may use for the map
MAPS = {"diff": ["Diffuse", "diffuse"], "nor_gl": ["nor_gl"], "arm": ["arm"]}


def get(url):
    parts = urllib.parse.urlparse(url)
    if parts.scheme != "https" or parts.hostname not in HOSTS:
        raise ValueError(f"refusing to contact {url}")
    with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90) as r:
        if urllib.parse.urlparse(r.geturl()).hostname not in HOSTS:
            raise ValueError(f"redirected away from Poly Haven: {r.geturl()}")
        return r.read()


def plan():
    info = json.loads(get("https://api.polyhaven.com/assets?t=textures"))
    jobs, manifest = [], {}
    for tid, uses in WANT.items():
        if tid not in info:
            print(f"missing from catalogue: {tid}")
            continue
        files = json.loads(get(f"https://api.polyhaven.com/files/{tid}"))
        maps = {}
        for name, keys in MAPS.items():
            entry = next((files[k][RES]["jpg"] for k in keys if RES in files.get(k, {})
                          and "jpg" in files[k][RES]), None)
            if not entry:
                print(f"{tid}: no {name} map at {RES}")
                continue
            jobs.append((tid, name, entry["url"], entry["size"], entry["md5"]))
            maps[name] = f"{name}.jpg"
        dims = info[tid].get("dimensions") or []
        manifest[tid] = {
            "maps": maps, "materials": uses, "sizeMetres": [round(d / 1000, 3) for d in dims[:2]],
            "authors": sorted(info[tid].get("authors", {})),
            "source": f"https://polyhaven.com/a/{tid}", "license": "CC0-1.0",
        }
    return jobs, manifest


def fetch(job):
    """Download one map unless a verified copy exists. Returns False if it fails verification."""
    tid, name, url, _size, md5 = job
    path = os.path.join(DEST, tid, f"{name}.jpg")
    if os.path.exists(path):
        with open(path, "rb") as f:
            if hashlib.md5(f.read()).hexdigest() == md5:
                return True
    data = get(url)
    if hashlib.md5(data).hexdigest() != md5 or data[:3] != b"\xff\xd8\xff":
        return False
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)
    return True


def main():
    jobs, manifest = plan()
    total = sum(j[3] for j in jobs) / 1e6
    print(f"{len(manifest)} textures, {len(jobs)} files, {total:.1f} MB from dl.polyhaven.org")
    if total > CAP_MB:
        sys.exit(f"over the {CAP_MB} MB cap, nothing downloaded")
    if "--plan" in sys.argv:
        for tid in manifest:
            print(f"  {tid}: {sum(j[3] for j in jobs if j[0] == tid) / 1e6:.1f} MB {manifest[tid]['sizeMetres']} m")
        return
    # A few at a time: quicker than one by one, still polite to a free service.
    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(fetch, jobs))
    bad = 0
    for (tid, name, *_), ok in zip(jobs, results):
        if not ok:
            print(f"rejected {tid}/{name}: checksum or type mismatch")
            manifest[tid]["maps"].pop(name, None)
            bad += 1
    with open(os.path.join(DEST, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=1)
    print(f"done, {len(jobs) - bad} verified, {bad} rejected")


if __name__ == "__main__":
    main()

"""Simulate the effect flipbooks and write them to assets/vfx/.

Usage:
  python tools/bake_vfx.py                 bake everything
  python tools/bake_vfx.py blast blastB    bake these clips and keep the others
  python tools/bake_vfx.py --quality 0.8   smaller files

The fluid solver lives in tools/fluid and runs in headless Edge through tools/capture.py. Standard library only.
Writes <clip>.webp (a column per frame, eight grey rows), motion.bin (signed bytes) and clips.json.
"""
import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "vfx")
CLIPS = ["blast", "blastB", "puff", "column", "steam", "flame", "dust",
         *(f"muzzle{i}" for i in range(6)), *(f"star{i}" for i in range(6)), *(f"splash{i}" for i in range(4))]


def capture(steps):
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "steps.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(steps, f)
        cmd = [sys.executable, os.path.join(ROOT, "tools", "capture.py"), "--url", "/tools/fluid/bake.html", "--steps", path]
        for _ in range(4):
            p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
            if p.stdout.lstrip().startswith("{"):
                break
            print("retry:", p.stderr.strip()[-160:], flush=True)
        else:
            sys.exit("no capture slot")
    report = json.loads(p.stdout)
    if report["errors"]:
        sys.exit("\n".join(report["errors"]))
    return [s.get("js") for s in report["steps"]]


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("clips", nargs="*", default=[])
    p.add_argument("--size", type=int, default=384)
    p.add_argument("--quality", type=float, default=0.86)
    a = p.parse_args()
    names = a.clips or CLIPS
    steps = []
    for n in names:
        steps += [{"js": f"await __bake(['{n}'], {a.size})"}, {"js": f"await __take('{n}', {a.quality})"}]
    results = capture(steps)[1::2]

    os.makedirs(OUT, exist_ok=True)
    info_path, motion_path = os.path.join(OUT, "clips.json"), os.path.join(OUT, "motion.bin")
    motion, info = {}, {"clips": {}}
    if os.path.exists(info_path) and a.clips:
        with open(info_path, encoding="utf-8") as f:
            info = json.load(f)
        with open(motion_path, "rb") as f:
            old = f.read()
        for n, c in info["clips"].items():
            motion[n] = old[c["motion"]:c["motion"] + info["small"] ** 2 * 2 * c["frames"]]
    for r in results:
        with open(os.path.join(OUT, r["name"] + ".webp"), "wb") as f:
            f.write(base64.b64decode(r["image"]))
        motion[r["name"]] = base64.b64decode(r["motion"])
        info["size"], info["small"] = r["size"], r["small"]
        info["clips"][r["name"]] = {"frames": r["frames"], "reach": round(r["reach"], 5), "power": r["power"], "loop": r["loop"]}
    at = 0
    with open(motion_path, "wb") as f:
        for n in info["clips"]:
            info["clips"][n]["motion"] = at
            at += f.write(motion[n])
    with open(info_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(info, f, indent=1)
    total = sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT))
    frames = sum(c["frames"] for c in info["clips"].values())
    print(f"{len(results)} clips baked, {frames} frames in all, {total / 1e6:.1f} MB on disk")


if __name__ == "__main__":
    main()

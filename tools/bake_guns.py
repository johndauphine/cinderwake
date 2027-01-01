"""Compute the slow parts of the gun models and write them to assets/weapons/baked.bin, so that the game loads faster.

Usage:
  python tools/bake_guns.py                          bake the guns of the game
  python tools/bake_guns.py --page shots/x.html      bake the guns of another page, such as one with a staging copy
  python tools/bake_guns.py --page ... --keep        and keep what the file holds, while old and new guns are both in use

Run it after any change to src/weapons/models or src/weapons/geo.js. Until then the game still shows the right guns,
but computes them at every load and logs a warning. Needs the server (tools/serve.py) to be running. The game is opened
in headless Edge through tools/capture.py, bakes again every model it has loaded, and is then opened once more to check
that it accepts the file. The format is described in src/weapons/baked.js. Standard library only.
"""
import argparse
import base64
import gzip
import json
import os
import struct
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "weapons", "baked.bin")
RECORD = """
const { record } = await import('/src/weapons/baked.js'), { createArsenal } = await import('/src/weapons/arsenal.js');
const tape = record(), again = createArsenal(__cw);
for (const { name } of __cw.systems.weapons.stats()) {
  const [id, lod] = name.split('|');
  if (lod === '2') again.slim(id); else again.build(id, { lod: Number(lod) });
}
const text = (bytes) => new Promise((done) => {
  const r = new FileReader();
  r.onload = () => done(r.result.split(',')[1]);
  r.readAsDataURL(new Blob([bytes]));
});
await Promise.all([...tape].map(async ([key, bytes]) => [key, await text(bytes)]))
"""


def play(page, steps):
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "steps.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(steps, f)
        cmd = [sys.executable, os.path.join(ROOT, "tools", "capture.py"), "--url", "/" + page.lstrip("/"), "--steps", path, "--logs"]
        p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")
    if not p.stdout.lstrip().startswith("{"):
        sys.exit(p.stderr.strip()[-600:])
    report = json.loads(p.stdout)
    if not report["ready"]:
        sys.exit("the game did not start:\n" + "\n".join(report["errors"]))
    return report


def differences(data):
    return bytes((a - b) & 255 for a, b in zip(data, b"\0" + data[:-1]))


def read():
    """The results in the present file: hash words -> differences."""
    with open(OUT, "rb") as f:
        data = gzip.decompress(f.read())
    count, found = struct.unpack_from("<I", data)[0], {}
    at = 4 + count * 12
    for i in range(count):
        a, b, size = struct.unpack_from("<III", data, 4 + i * 12)
        found[a, b] = data[at:at + size]
        at += size
    return found


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--page", default="index.html")
    p.add_argument("--keep", action="store_true")
    a = p.parse_args()
    page = a.page

    made = play(page, [{"js": RECORD}])["steps"][0].get("js")
    if not isinstance(made, list) or not made:
        sys.exit(f"nothing was baked: {made}")
    results = read() if a.keep else {}
    for key, text in made:
        results[tuple(map(int, key.split(",")))] = differences(base64.b64decode(text))
    head, body = struct.pack("<I", len(results)), b""
    for key, data in results.items():
        head += struct.pack("<III", *key, len(data))
        body += data
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "wb") as f:
        # No time stamp, so that the same guns always give the same file.
        f.write(gzip.compress(head + body, 9, mtime=0))
    print(f"{len(results)} results, {len(body) / 1e6:.1f} MB, stored as {os.path.getsize(OUT) / 1e6:.2f} MB in {os.path.relpath(OUT, ROOT)}")

    refused = [line for line in play(page, [])["logs"] if "baked.bin" in line]
    if refused:
        sys.exit("the game does not accept the file:\n" + "\n".join(refused))
    print("the game accepts the file")


if __name__ == "__main__":
    main()

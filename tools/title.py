"""Keeps the title screen in index.html, which shows before any script runs, the same as the game's own title.

Usage:
  python tools/title.py            makes assets/hud/title.webp anew and updates index.html
  python tools/title.py --check    changes nothing; warns and ends with code 1 if the live title has moved away
  --port 8123                      where the server for this project folder runs

The picture is the first frame of the title's first camera shot, 3440x1440, without rain, grain or HUD.
index.html also holds a tiny blurred copy of it, and the title's styles, logo and words from src/hud.
Run it after a change to the arena, the lighting, src/hud/style.js, src/hud/menus.js or TITLE_SHOTS, and before every update.
"""
import argparse
import base64
import json
import os
import re
import sys

import capture

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STILL = os.path.join(ROOT, 'assets', 'hud', 'title.webp')
INDEX = os.path.join(ROOT, 'index.html')
W, H = 3440, 1440
MAX_KB = 270
# The live view never repeats exactly: smoke and clouds drift. These limits lie above that.
MEAN_LIMIT, CELLS_LIMIT, CELL_DIFF = 3.0, 0.005, 14

HOLD = """await (async () => {
  const c = __cw, s = c.systems, shot = (await import('/src/hud/index.js')).TITLE_SHOTS[0];
  c.loop.paused = true;
  s.vfx.rain(0); s.render.setGrade({ grain: 0 }); s.hud.root.style.display = 'none';
  s.hud.lateUpdate = () => { const k = c.camera; k.position.set(...shot.a); k.lookAt(...shot.look); if (k.fov !== shot.fov) { k.fov = shot.fov; k.updateProjectionMatrix(); } };
  // Hold one pose and converge temporal effects on a fixed simulation tick.
  // The live title normally advances at whatever frame rate the machine delivers.
  c.loop.step(Math.max(1, Math.round((4 - c.time.t) * 60) - 30));
  s.render.cut?.();
  for (let i = 0; i < 30; i++) {
    await new Promise(requestAnimationFrame);
    c.loop.step(1);
  }
})()"""
# Both pictures on a grid of 86 x 36 cells: the mean difference, and the share of cells that differ clearly. Out of 255.
COMPARE = """await (async () => {
  const cells = async (url) => {
    const g = new OffscreenCanvas(86, 36).getContext('2d');
    g.drawImage(await createImageBitmap(await (await fetch(url, { cache: 'no-store' })).blob(), { resizeWidth: 86, resizeHeight: 36, resizeQuality: 'high' }), 0, 0);
    return g.getImageData(0, 0, 86, 36).data;
  };
  const a = await cells('/assets/hud/title.webp'), b = await cells('data:image/webp;base64,' + %s);
  let sum = 0, far = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
    sum += d; if (d > %d) far++;
  }
  return { mean: sum / (a.length / 4), far: far / (a.length / 4) };
})()"""


class TitlePage(capture.Page):
    """Takes the still, its tiny copy and the comparison where capture.py would save a screenshot."""
    taken = {}

    def shot(self, path):
        for quality in range(75, 40, -5):
            full = self.call('Page.captureScreenshot', format='webp', quality=quality)['data']
            if len(full) * 0.75 < MAX_KB * 1024:
                break
        clip = dict(x=0, y=0, width=W, height=H, scale=48 / W)
        tiny = self.call('Page.captureScreenshot', format='webp', quality=50, clip=clip)['data']
        diff = self.js(COMPARE % (json.dumps(full), CELL_DIFF)) if os.path.exists(STILL) else None
        self.taken.update(full=full, tiny=tiny, diff=diff)
        return path


def read(*path):
    with open(os.path.join(ROOT, *path), encoding='utf-8') as f:
        return f.read()


def title_parts():
    """The styles the title needs, and its logo, words and menu, out of src/hud."""
    js, menus = read('src', 'hud', 'style.js'), read('src', 'hud', 'menus.js')
    css = js[js.index('export const CSS = `') + 20:js.rindex('`')]
    # Inline the same texture fragments for the title before modules load.
    for name in ('BRUSHED', 'FASTENER'):
        match = re.search(r'const ' + name + r' = `(.*?)`;', js, re.S)
        if not match:
            sys.exit(f'Cannot find {name} in src/hud/style.js')
        css = css.replace('${' + name + '}', match.group(1))
    if '${' in css:
        sys.exit('Unresolved title CSS expression in src/hud/style.js')
    css = re.sub(r'/\*.*?\*/', '', css, flags=re.S)
    wanted = ['.cw', '.cw *', '.plate', '.plate::before,.plate::after', '.plate::before', '.plate::after', '.f,.opt', '.f.cur,.opt.cur',
              '.key', '.key+.key', '.scr', '.scr.on', '.scr button,.scr a,.scr .sl,.scr .scroll', '.scr button,.scr a', '.item', '.scrim',
              '.title .veil', '.title .col', '.title svg.logo', '.title .sub', '.title nav', '.panel', '.scr h1', '.panel.slim',
              '.legend', '.legend span', '.cw.menu .legend']
    rules = {}
    for selector, body in re.findall(r'([^{}]+)\{([^{}]*)\}', css):
        rules.setdefault(selector.strip(), []).append(f'{selector.strip()}{{{body.strip()}}}')
    missing = [s for s in wanted if s not in rules]
    if missing:
        sys.exit(f'src/hud/style.js no longer has these rules, which the title needs: {missing}. Update the list in tools/title.py.')
    style = '\n'.join(r.replace('\n', '') for s in wanted for r in rules[s])
    logo = re.search(r'=> `(<svg class="logo".*?</svg>)`', menus, re.S).group(1).replace('${n}', '0')
    words = re.search(r"el\('p', 'sub', col, '(.*?)'\)", menus).group(1)
    items = re.findall(r"button\(nav, '(.*?)'", menus)
    nav = ''.join(f'<button class="item f{" cur" if i == 0 else ""}">{t}</button>' for i, t in enumerate(items))
    return style, f'{logo}\n<p class="sub">{words}</p><nav class="plate">{nav}</nav>'


def with_parts(page):
    style, title = title_parts()
    for start, end, text in (('/* CSS from src/hud */', '/* end CSS */', style), ('<!-- TITLE from src/hud -->', '<!-- end TITLE -->', title)):
        i, j = page.index(start) + len(start), page.index(end)
        page = f'{page[:i]}\n{text}\n{page[j:]}'
    return page


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--check', action='store_true')
    p.add_argument('--port', type=int, default=8123)
    a = p.parse_args()
    page = read('index.html')
    fresh = with_parts(page)

    capture.Page = TitlePage
    steps = os.path.join(capture.tempfile.mkdtemp(prefix='cw_title_'), 'steps.json')
    with open(steps, 'w', encoding='utf-8') as f:
        json.dump([{'js': HOLD, 'wait': 180, 'out': 'title'}], f)
    job = argparse.Namespace(url='/index.html?fixed', out=None, steps=steps, size=f'{W}x{H}', port=a.port, ready='window.__READY && !document.getElementById("early")',
                             timeout=170, logs=False, gpu='fast', cold=False)
    try:
        with capture.Lock() as lock:
            report = capture.run(job, lock.held[0])
    finally:
        capture.shutil.rmtree(os.path.dirname(steps))
    if not report['ready'] or report['errors']:
        sys.exit(f"The title did not load cleanly, so nothing was changed: {report['errors'] or 'not ready in time'}")
    taken, diff = TitlePage.taken, TitlePage.taken['diff']
    moved = not diff or diff['mean'] > MEAN_LIMIT or diff['far'] > CELLS_LIMIT
    seen = f"{diff['mean']:.1f} of 255 on average, {diff['far']:.1%} of the picture clearly" if diff else 'there is no still yet'

    if a.check:
        if moved:
            print(f'WARNING: the live title view has moved away from the still ({seen}). Run: python tools/title.py')
        if fresh != page:
            print('WARNING: the title in index.html is behind src/hud. Run: python tools/title.py')
        if not moved and fresh == page:
            print(f'The title screen matches the game (difference: {seen}).')
        sys.exit(1 if moved or fresh != page else 0)

    still = base64.b64decode(taken['full'])
    os.makedirs(os.path.dirname(STILL), exist_ok=True)
    with open(STILL, 'wb') as f:
        f.write(still)
    fresh, n = re.subn(r'url\(data:image/webp;base64,[^)]*\)', lambda _: f"url(data:image/webp;base64,{taken['tiny']})", fresh)
    if n != 1:
        sys.exit(f'index.html has {n} places for the blurred picture, not 1. The still is written, index.html is not.')
    with open(INDEX, 'w', encoding='utf-8', newline='') as f:
        f.write(fresh)
    print(f'Wrote {STILL} ({len(still) // 1024} KB) and index.html. Difference from the still before: {seen}.')


if __name__ == '__main__':
    main()

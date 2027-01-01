/** Enamel signs: thick iron plates with bolts, painted on a canvas atlas. */
import * as THREE from 'three';
import { chamferBox, hexBolt, merge } from './geo.js';
import { M } from './kit.js';
import { GATES, HALF_X, HALF_Z, TERRACE, WALL, onWall } from './layout.js';

const FACE = '700 72px Bahnschrift, "Segoe UI", sans-serif', SMALL = '600 38px Bahnschrift, "Segoe UI", sans-serif';
/** Distance of the bolts from the rim, in pixels of a 512 x 256 board; thickness of the plate in metres. */
const INSET = 34, THICK = 0.035;

function texture(w, h, paint, srgb = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** One enamel board in the cell at cx, cy. Damage stays by the rims and the bolts, so the lettering is never covered. */
function paintBoard(x, cx, cy, w, h, [title, line], dark, rng) {
  const blob = (px, py, r, color, alpha) => {
    x.fillStyle = color; x.globalAlpha = alpha; x.beginPath();
    for (let q = 0; q < 9; q++) { const a = (q / 9) * 6.283, k = r * rng.range(0.55, 1.1); x.lineTo(px + Math.cos(a) * k, py + Math.sin(a) * k); }
    x.fill(); x.globalAlpha = 1;
  };
  x.save(); x.beginPath(); x.rect(cx, cy, w, h); x.clip();

  // Old enamel, well below white: a dark corner stays dark, and a lamp is what makes the board readable.
  x.fillStyle = dark ? '#5a2618' : '#857a5e'; x.fillRect(cx, cy, w, h);
  const soot = x.createLinearGradient(0, cy, 0, cy + h);
  soot.addColorStop(0, 'rgba(18,15,12,0.5)'); soot.addColorStop(0.35, 'rgba(18,15,12,0.08)'); soot.addColorStop(1, 'rgba(18,15,12,0.3)');
  x.fillStyle = soot; x.fillRect(cx, cy, w, h);

  x.strokeStyle = x.fillStyle = dark ? '#a89c7c' : '#1c2022'; x.lineWidth = 6; x.strokeRect(cx + 22, cy + 22, w - 44, h - 44);
  x.textAlign = 'center'; x.font = FACE; x.fillText(title, cx + w / 2, cy + 122, w - 100);
  x.font = SMALL; x.fillText(line, cx + w / 2, cy + 184, w - 120);

  // Rust runs down from every bolt, each run fading out at its own length.
  for (const bx of [INSET, w - INSET]) for (const by of [INSET, h - INSET]) {
    for (let k = 0; k < 4; k++) {
      const len = rng.range(0.3, 1) * (by < h / 2 ? 170 : 34), run = x.createLinearGradient(0, cy + by, 0, cy + by + len);
      run.addColorStop(0, 'rgba(40,19,10,0.95)'); run.addColorStop(1, 'rgba(40,19,10,0)');
      x.fillStyle = run; x.fillRect(cx + bx + rng.range(-9, 9), cy + by, rng.range(3, 9), len);
    }
    for (let k = 0; k < 4; k++) blob(cx + bx + rng.range(-13, 13), cy + by + rng.range(-11, 11), rng.range(5, 10), '#3a1d10', 0.8);
  }
  // Enamel lost along the rim, most of it at the bottom: a rusty halo, then bare dark iron.
  for (let k = 0; k < 95; k++) {
    const side = rng(), t = rng(), near = rng() ** 2 * 20, r = rng.range(3, 14);
    const [px, py] = side < 0.45 ? [t * w, h - near] : side < 0.6 ? [t * w, near] : [side < 0.8 ? near : w - near, t ** 0.6 * h];
    blob(cx + px, cy + py, r * 1.5, '#4a2413', 0.6); blob(cx + px, cy + py, r, '#171412', 0.95);
  }
  // The outermost pixels are bare iron. The sides of the plate and the bolts take their colour from the top left corner.
  x.strokeStyle = '#1d1815'; x.lineWidth = 8; x.strokeRect(cx, cy, w, h);
  x.restore();
}

/** `numerals` are the big painted gate numbers as { no, m, dark }. */
export function createSigns(ctx, group, numerals) {
  const rng = ctx.rng.fork(47);
  /** Cell n of an atlas `cols` wide and 4 rows high, counted from the top left. */
  const plane = (cols, n) => {
    const g = new THREE.PlaneGeometry(1, 1), uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (uv.getX(i) + (n % cols)) / cols, 1 - (1 - uv.getY(i) + Math.floor(n / cols)) / 4);
    return g;
  };
  /** Maps the front of a part `w` wide and w / 2 high to board n, and everything else to the bare iron in its corner. */
  const mapped = (src, n, w, front) => {
    const g = src.clone(), { position: p, normal, uv } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      const face = front && normal.getZ(i) > 0.9, u = face ? p.getX(i) / w + 0.5 : 0.004, v = face ? p.getY(i) / (w / 2) + 0.5 : 0.992;
      uv.setXY(i, (u + (n % 2)) / 2, 1 - (1 - v + Math.floor(n / 2)) / 4);
    }
    return g;
  };
  // Three rows of enamel boards, then the gate numbers. Original wording for this world only.
  const BOARDS = [['TIDEGATE', 'FOUNDRY  No.2'], ['HESPER DEEP', 'PRESSURE MAIN'], ...GATES.map((g) => [`${g.kind.toUpperCase()}  ${g.no}`, g.kind === 'sluice' ? 'STAND CLEAR' : g.no === 1 ? 'LIFT DOOR' : 'SMOKE HOOD'])];
  const signs = texture(1024, 1024, (x, W, H) => {
    BOARDS.forEach((text, i) => paintBoard(x, (i % 2) * (W / 2), Math.floor(i / 2) * (H / 4), W / 2, H / 4, text, i % 2 === 1, rng));
    x.textAlign = 'center';
    for (const { no, dark } of numerals) {
      const w = W / 4, cx = (no - 0.5) * w, y0 = H - w;
      x.save(); x.beginPath(); x.rect(cx - w / 2, y0, w, w); x.clip();
      x.font = FACE.replace('72', '300'); x.fillStyle = dark ? '#1c1f20' : '#cfc6a8'; 
      // By the painted shape, not by the width the font reserves. A 1 carries its weight in the stem, a 3 in its bowls, both right of the middle.
      const ink = x.measureText(no), lean = { 1: 0.14, 3: 0.05 }[no] || 0, wide = ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight;
      x.fillText(no, cx + (ink.actualBoundingBoxLeft - ink.actualBoundingBoxRight) / 2 - lean * wide, y0 + 233);
      // Paint flaked away in chips and long scratches.
      x.globalCompositeOperation = 'destination-out';
      for (let k = 0; k < 46; k++) { x.beginPath(); x.ellipse(cx + rng.range(-0.4, 0.4) * w, y0 + rng() * w, rng.range(1, 3.5), rng.range(2, 15), rng.range(-0.5, 0.5), 0, 6.3); x.fill(); }
      x.restore();
    }
  }, true);
  const boards = [];
  const board = (n, x, y, z, yaw, w) => {
    const at = M(x, y, z, yaw), dx = w * (0.5 - INSET / 512), dy = w * (0.25 - INSET / 512);
    boards.push({ g: mapped(chamferBox(w, w / 2, THICK, 0.006), n, w, true), m: at });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) boards.push({ g: mapped(hexBolt(0.016), n, w, false), m: at.clone().multiply(M(sx * dx, sy * dy, THICK / 2, 0, Math.PI / 2, rng() * 6)) });
  };
  board(0, 0, 7.28, HALF_Z - 0.17, Math.PI, 1.55);
  GATES.forEach((g, i) => { const w = WALL[g.wall], [x, z] = onWall(w, g.at - g.w / 2 - 1.5, -0.2); board(2 + i, x, 2.3, z, w.yaw, 1.1); });
  for (const { no, m } of numerals) boards.push({ g: plane(4, 11 + no), m });
  board(1, TERRACE.x1 + 0.05, 1.45, 10.6, Math.PI / 2, 1.1); board(1, HALF_X - 0.2, 3.4, 10, -Math.PI / 2, 1.2);
  const sign = new THREE.Mesh(merge(boards), new THREE.MeshStandardMaterial({ map: signs, roughness: 0.4, metalness: 0.1, alphaTest: 0.45, side: THREE.DoubleSide }));
  sign.receiveShadow = true;
  group.add(sign);
}

/** Enamel signs, drawn on a canvas atlas. */
import * as THREE from 'three';
import { merge } from './geo.js';
import { M } from './kit.js';
import { GATES, HALF_X, HALF_Z, TERRACE, WALL, onWall } from './layout.js';

function texture(w, h, paint, srgb = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export function createSigns(ctx, group) {
  const rng = ctx.rng.fork(47);
  const plane = (atlas, n) => {
    const g = new THREE.PlaneGeometry(1, 1), uv = g.attributes.uv;
    // 2 x 2 atlas cell n.
    for (let i = 0; i < 4; i++) uv.setXY(i, (uv.getX(i) + (n % 2)) / atlas, (uv.getY(i) + Math.floor(n / 2)) / atlas);
    return g;
  };
  // Enamel signs. Original wording for this world only.
  const signs = texture(1024, 512, (x, W, H) => {
    const cells = [['TIDEGATE', 'FOUNDRY  No.2'], ['SLUICE  A', 'STAND CLEAR'], ['KILN  3', 'LIFT DOOR'], ['HESPER DEEP', 'PRESSURE MAIN']];
    cells.forEach(([a, b], i) => {
      const cx = (i % 2) * (W / 2), cy = Math.floor(i / 2) * (H / 2), w = W / 2, h = H / 2;
      x.save(); x.beginPath(); x.rect(cx, cy, w, h); x.clip();
      x.fillStyle = i % 2 ? '#8d3f22' : '#c9b98f'; x.fillRect(cx, cy, w, h);
      x.strokeStyle = x.fillStyle = i % 2 ? '#d8cda8' : '#23282b'; x.lineWidth = 7; x.strokeRect(cx + 20, cy + 20, w - 40, h - 40);
      x.textAlign = 'center'; x.font = '700 72px Bahnschrift, "Segoe UI", sans-serif'; x.fillText(a, cx + w / 2, cy + 122, w - 80);
      x.font = '600 38px Bahnschrift, "Segoe UI", sans-serif'; x.fillText(b, cx + w / 2, cy + 184, w - 90);
      // Enamel lost around the fixings and along the bottom edge.
      for (let k = 0; k < 90; k++) {
        const e = rng() < 0.6, px = cx + (e ? rng.pick([26, w - 26]) + rng.range(-26, 26) : rng() * w), py = cy + (e ? rng.pick([24, h - 24]) + rng.range(-22, 22) : h - rng() ** 3 * h);
        x.fillStyle = rng.pick(['#2a1c15', '#4a2a19', '#1d1917']); x.globalAlpha = 0.85; x.beginPath();
        for (let q = 0; q < 7; q++) { const a2 = (q / 7) * 6.283, r = rng.range(2, 13); x.lineTo(px + Math.cos(a2) * r, py + Math.sin(a2) * r); }
        x.fill();
      }
      x.globalAlpha = 1; x.restore();
    });
  }, true);
  const boards = [];
  const board = (n, x, y, z, yaw, w) => { const g = plane(2, [2, 3, 0, 1][n]); boards.push({ g, m: M(x, y, z, yaw, 0, 0, w, w / 2, 1) }); };
  board(0, 0, 7.28, HALF_Z - 0.17, Math.PI, 1.55);
  for (const g of GATES) { const w = WALL[g.wall], [x, z] = onWall(w, g.at - g.w / 2 - 1.5, -0.2); board(g.kind === 'kiln' ? 2 : 1, x, 2.3, z, w.yaw, 1.1); }
  board(3, TERRACE.x1 + 0.05, 1.45, 10.6, Math.PI / 2, 1.1); board(3, HALF_X - 0.2, 3.4, 10, -Math.PI / 2, 1.2);
  const sign = new THREE.Mesh(merge(boards), new THREE.MeshStandardMaterial({ map: signs, roughness: 0.4, metalness: 0.1, side: THREE.DoubleSide }));
  sign.receiveShadow = true;
  group.add(sign);
}

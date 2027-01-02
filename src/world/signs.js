/** Enamel signs: thick iron plates with bolts. signart.js paints them. */
import * as THREE from 'three';
import { aside } from '../core/aside.js';
import { chamferBox, hexBolt, merge } from './geo.js';
import { M } from './kit.js';
import { GATES, HALF_X, HALF_Z, TERRACE, WALL, onWall } from './layout.js';
import { INSET } from './signart.js';

/** Thickness of a plate in metres. */
const THICK = 0.035;

/** Paints the atlas on a second thread while the arena is built. `numerals` are the big painted gate numbers as { no, m, dark }. */
export function paintSigns(ctx, numerals) {
  // Three rows of enamel boards, then the gate numbers. Original wording for this world only.
  const BOARDS = [['TIDEGATE', 'FOUNDRY  No.2'], ['HESPER DEEP', 'PRESSURE MAIN'], ...GATES.map((g) => [`${g.kind.toUpperCase()}  ${g.no}`, g.kind === 'sluice' ? 'STAND CLEAR' : g.no === 1 ? 'LIFT DOOR' : 'SMOKE HOOD'])];
  const bolts = 4 * (GATES.length + 3); // on every plate that createSigns hangs up
  return aside(new URL('./signart.js', import.meta.url).href, 'signs', BOARDS, numerals.map(({ no, dark }) => ({ no, dark })), ctx.rng.seedOf(47), bolts);
}

/** `painted` is what paintSigns resolved to. */
export function createSigns(group, numerals, painted) {
  const signs = new THREE.Texture(painted.sheet), spin = painted.spin.values();
  signs.flipY = false; // the bitmap is turned over already
  signs.anisotropy = 8; signs.colorSpace = THREE.SRGBColorSpace; signs.needsUpdate = true;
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
  const boards = [];
  const board = (n, x, y, z, yaw, w) => {
    const at = M(x, y, z, yaw), dx = w * (0.5 - INSET / 512), dy = w * (0.25 - INSET / 512);
    boards.push({ g: mapped(chamferBox(w, w / 2, THICK, 0.006), n, w, true), m: at });
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) boards.push({ g: mapped(hexBolt(0.016), n, w, false), m: at.clone().multiply(M(sx * dx, sy * dy, THICK / 2, 0, Math.PI / 2, spin.next().value * 6)) });
  };
  board(0, 0, 7.28, HALF_Z - 0.17, Math.PI, 1.55);
  GATES.forEach((g, i) => { const w = WALL[g.wall], [x, z] = onWall(w, g.at - g.w / 2 - 1.5, -0.2); board(2 + i, x, 2.3, z, w.yaw, 1.1); });
  for (const { no, m } of numerals) boards.push({ g: plane(4, 11 + no), m });
  board(1, TERRACE.x1 + 0.05, 1.45, 10.6, Math.PI / 2, 1.1); board(1, HALF_X - 0.2, 3.4, 10, -Math.PI / 2, 1.2);
  const sign = new THREE.Mesh(merge(boards), new THREE.MeshStandardMaterial({ map: signs, roughness: 0.4, metalness: 0.1, alphaTest: 0.45, side: THREE.DoubleSide }));
  sign.receiveShadow = true;
  group.add(sign);
}

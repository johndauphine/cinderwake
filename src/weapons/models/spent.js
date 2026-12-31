/** Spent parts thrown from the guns: the Tidebreaker's rivet collars and the Hullgate's cartridge bases. */
import * as G from '../geo.js';

export function collar(kit) {
  kit.add(G.turn([[-0.005, 0.0062], [-0.005, 0.0088], [-0.002, 0.0098], [0.004, 0.0088], [0.005, 0.0068], [0.005, 0.0062], [-0.005, 0.0062]], { segs: 14, round: 0.0006 }), 'brass', { tone: 0.7 });
}

export function casing(kit) {
  kit.add(G.turn([[-0.024, 0], [-0.024, 0.0106], [-0.021, 0.0118], [-0.017, 0.0118], [-0.016, 0.0106], [0.022, 0.0101], [0.0235, 0.0085], [0.0215, 0.0085], [-0.018, 0.0088], [-0.018, 0]], { segs: 16, round: 0.0006 }), 'brass', { tone: 0.6 });
}

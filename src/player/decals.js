/** The painted markings of the suit. surface.js has them drawn on a second thread, so no three and no document in here. */
import { fbm, sstep } from './layers.js';

export function decals(name, number) {
  const S = 512, c = new OffscreenCanvas(S, S), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = (s, px, x, y, w) => { g.font = `700 ${px}px Bahnschrift, "DIN Alternate", "Arial Narrow", sans-serif`; g.fillText(s, x, y, w); };
  text(name, 104, 128, 68, 236);
  text(number, 232, 384, 136, 236);
  text('HESPER DEEP', 34, 128, 172, 236); text('SALVAGE  W.14', 26, 128, 214, 236);
  g.lineWidth = 5; g.strokeRect(10, 266, 236, 108); text('VENT BEFORE', 34, 128, 300, 220); text('OPENING', 34, 128, 342, 220);
  g.beginPath(); g.moveTo(272, 340); g.lineTo(320, 272); g.lineTo(368, 340); g.lineTo(336, 340); g.lineTo(336, 374); g.lineTo(304, 374); g.lineTo(304, 340); g.fill();
  text('NO. 3118  300 M', 27, 128, 416, 236); text('TESTED', 27, 128, 454, 236);
  // Break the paint up so it reads as sprayed and scraped.
  const img = g.getImageData(0, 0, S, S), chip = fbm(S, 40, 40, 4, 555, 0.6);
  for (let i = 0; i < S * S; i++) img.data[i * 4 + 3] *= sstep(0.4, 0.5, 1 - chip[i]) * 0.85;
  // Stencil bridges.
  for (let y = 0; y < 256; y++) for (const x0 of [330, 440]) for (let x = x0; x < x0 + 7; x++) img.data[(y * S + x) * 4 + 3] = 0;
  g.putImageData(img, 0, 0);
  return createImageBitmap(c, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

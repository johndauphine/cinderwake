/** Line icons on a 24-unit grid, drawn to look scribed: one stroke weight, open joints, a few solid parts. */
const G = {
  // perks
  ring: 'M12 7.5a4.5 4.5 0 1 0 .01 0M12 1.5v2.6M12 19.9v2.6M1.5 12h2.6M19.9 12h2.6M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M19.4 4.6l-1.8 1.8M6.4 17.6l-1.8 1.8',
  rivet: 'M5 9a7 5.5 0 0 1 14 0zM9 9v8l3 4 3-4V9M3 9h18',
  ingot: 'M7 7h10l4 10H3zM7 7l2 10M17 7l-2 10',
  shards: 'M12 12L8 3l6 2zM12 12l9-3-2 7zM12 12l3 9-7-2zM12 12l-9 2 2-7z',
  wave: 'M2 9c3-4 5-4 7 0s4 4 7 0 4-3 6-1M2 15c3-4 5-4 7 0s4 4 7 0 4-3 6-1M2 20h20',
  anchor: 'M3 20h18M5 20l2-9h10l2 9M9 11V6h6v5M12 6V2.5',
  heart: 'M12 3a9 9 0 1 0 9 9M12 3v5M12 3l4-1M7 12h2.5l1.5-3 2.5 6 1.5-3H18',
  lung: 'M12 3v9M12 9c-2 0-2 2-4 2-3 1-4 5-4 9 4 0 6-1 7-4M12 9c2 0 2 2 4 2 3 1 4 5 4 9-4 0-6-1-7-4',
  hourglass: 'M5 3h14M5 21h14M7 3c0 5 4 6 5 9 1-3 5-4 5-9M7 21c0-5 4-6 5-9 1 3 5 4 5 9M9.5 18.5h5',
  brand: 'M12 2.5l8 9.5-8 9.5L4 12zM12 7.5l3.8 4.5-3.8 4.5L8.200 12z',
  lens: 'M12 5C6.500 5 3 12 3 12s3.500 7 9 7 9-7 9-7-3.500-7-9-7zM12 9a3 3 0 1 0 .01 0M12 1.500v2M12 20.500v2',
  barb: 'M2 16h20M2 20h20M6 16c0-6 1-9 5-10-1 3 0 4 2 5M15 16c0-5 1-7 4-8-1 3 0 3 2 4',
  bolt: 'M13 2L6 13h5l-2 9 9-12h-6z',
  bell: 'M12 3v2M7 17c1-2 1-3 1-6a4 4 0 0 1 8 0c0 3 0 4 1 6zM5 17h14M11 20h2M3 7c0-2 .5-3 1.500-4M21 7c0-2-.5-3-1.500-4',
  turret: 'M8 8h9v4H8zM17 9.500h5M12 12v3M12 15l-6 6M12 15l6 6M12 15v6M8 9l-3-1v4l3-1',
  wrench: 'M4 20l9-9M13 11l-1-4 4-4 1 3 3 1-4 4zM5 14l5 5',
  press: 'M5 21h14M7 21V7M17 21V7M4 7h16M12 3v8M9 11h6v3H9zM10 18h4M8 3h8',
  flame: 'M12 21c-4 0-7-3-7-7 0-3 2-4 3-7 2 1 2 3 2 4 2-2 3-5 2-8 4 2 7 6 7 11 0 4-3 7-7 7zM12 21c-2 0-3-1-3-3s2-3 3-5c1 2 3 3 3 5s-1 3-3 3z',
  barrier: 'M3 7h18M3 12h18M3 17h18M6 4v17M18 4v17M10 9.500h4',
  // interface
  flask: 'M9 3h6M10 3v5l-4 7a4 4 0 0 0 3.500 6h5a4 4 0 0 0 3.500-6l-4-7V3M8 15h8',
  skull: 'M12 3l3 5-2 3 4 1-1 5-4 4-4-4-1-5 4-2-2-3z',
  link: 'M9 15l6-6M10 6l2-2a4 4 0 0 1 6 6l-2 2M14 18l-2 2a4 4 0 0 1-6-6l2-2',
  // weapons, side view
  tidebreaker: 'M1 10h4l1-2h9v2h7v2h-7l-1 2h-3l-1 5H7l1-5H6l-1 2H1z',
  hullgate: 'M1 10h5l1-2h7v1h9v2h-9v1h9v2H13l-1 1H9l-1 4H5l1-5H1z',
  longshore: 'M1 11h4l2-3h6v3h10M13 13H9l-1 5H5l1-5H1M15 11v3M18 11v2M9 6h5',
};

export function glyph(name, cls = '') {
  const d = G[name] || G.ring;
  return `<svg class="g ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
}
export const hasGlyph = (name) => name in G;

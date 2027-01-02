/**
 * Icons on a 24-unit grid. A string is scribed linework; a pair [lines, solid] adds punched-out metal, where a shape
 * inside another is a hole. stamp() sinks any of them into a brass tag.
 */
const G = {
  // perks
  // Three tongues of flame thrown out of a vent grille.
  ring: ['', 'M4.500 17.800h15v3.700h-15zM6.800 19h2.300v1.300H6.800zM10.850 19h2.300v1.300h-2.300zM14.900 19h2.300v1.300h-2.300zM12 1.500c.6 3 3.100 4.900 3.100 8.700 0 3.100-1.300 5.300-3.100 6-1.800-.7-3.100-2.900-3.100-6 0-1.900 1-2.800 1.400-4.200.8.6 1.200 1.400 1.300 2.300.8-1.900.8-4.400.4-6.800zM2.300 5.500c2.200 1.100 4.700 3.300 5.400 6.400.4 1.800.3 3.100.1 4.200-2.700-.5-4.700-2.500-5.200-5.200-.3-1.900 0-3.700-.3-5.400zM21.700 5.500c-2.200 1.100-4.700 3.300-5.400 6.400-.4 1.800-.3 3.100-.1 4.200 2.700-.5 4.700-2.500 5.200-5.200.3-1.900 0-3.700.3-5.400z'],
  rivet: 'M5 9a7 5.5 0 0 1 14 0zM9 9v8l3 4 3-4V9M3 9h18',
  ingot: 'M7 7h10l4 10H3zM7 7l2 10M17 7l-2 10',
  shards: 'M12 12L8 3l6 2zM12 12l9-3-2 7zM12 12l3 9-7-2zM12 12l-9 2 2-7z',
  wave: 'M2 9c3-4 5-4 7 0s4 4 7 0 4-3 6-1M2 15c3-4 5-4 7 0s4 4 7 0 4-3 6-1M2 20h20',
  anchor: 'M3 20h18M5 20l2-9h10l2 9M9 11V6h6v5M12 6V2.5',
  heart: 'M12 3a9 9 0 1 0 9 9M12 3v5M12 3l4-1M7 12h2.5l1.5-3 2.5 6 1.5-3H18',
  lung: 'M12 3v9M12 9c-2 0-2 2-4 2-3 1-4 5-4 9 4 0 6-1 7-4M12 9c2 0 2 2 4 2 3 1 4 5 4 9-4 0-6-1-7-4',
  hourglass: 'M5 3h14M5 21h14M7 3c0 5 4 6 5 9 1-3 5-4 5-9M7 21c0-5 4-6 5-9 1 3 5 4 5 9M9.5 18.5h5',
  brand: 'M12 2.5l8 9.5-8 9.5L4 12zM12 7.5l3.8 4.5-3.8 4.5L8.2 12z',
  lens: 'M12 5C6.500 5 3 12 3 12s3.500 7 9 7 9-7 9-7-3.500-7-9-7zM12 9a3 3 0 1 0 .01 0M12 1.500v2M12 20.500v2',
  barb: 'M2 16h20M2 20h20M6 16c0-6 1-9 5-10-1 3 0 4 2 5M15 16c0-5 1-7 4-8-1 3 0 3 2 4',
  bolt: 'M13 2L6 13h5l-2 9 9-12h-6z',
  // A harbour bell slung from its beam, split from lip to crown.
  bell: ['', 'M3 2.200h18v2.600H3zM10.300 4.800h3.400v2.100h-3.400zM11.200 7.300l1 2.100-1.800 2.600 1.700 2.300-1.300 4.100H3.800c2-2 2.500-3.700 2.700-6 .2-2.900 1.700-4.900 4.700-5.100zM12.700 7.300c3 .2 4.600 2.200 4.800 5.100.2 2.300.7 4 2.700 6h-7.900l1.300-3.900-1.700-2.500 1.900-2.700zM10.300 19.500h3.400l-.7 2.700h-2z'],
  turret: 'M8 8h9v4H8zM17 9.500h5M12 12v3M12 15l-6 6M12 15l6 6M12 15v6M8 9l-3-1v4l3-1',
  wrench: 'M4 20l9-9M13 11l-1-4 4-4 1 3 3 1-4 4zM5 14l5 5',
  press: 'M5 21h14M7 21V7M17 21V7M4 7h16M12 3v8M9 11h6v3H9zM10 18h4M8 3h8',
  flame: 'M12 21c-4 0-7-3-7-7 0-3 2-4 3-7 2 1 2 3 2 4 2-2 3-5 2-8 4 2 7 6 7 11 0 4-3 7-7 7zM12 21c-2 0-3-1-3-3s2-3 3-5c1 2 3 3 3 5s-1 3-3 3z',
  barrier: 'M3 7h18M3 12h18M3 17h18M6 4v17M18 4v17M10 9.500h4',
  // interface
  // Ember flask: a squat iron canister with a slotted window, a strap lever and a ring to pull.
  flask: ['M9.300 3.400a2 2 0 1 1-.01 0M15.200 6.900l3.700 1.400v3', 'M9.200 5.700h6v2.600h-6zM6.700 9.100h10.600l1.700 2.300v7.300l-2.100 3.100H7.100L5 18.700v-7.300zM8.200 12.600v5.800h1.700v-5.800zM11.150 12.600v5.800h1.700v-5.800zM14.100 12.600v5.800h1.700v-5.800z'],
  // The suit: a diver's helmet with its window.
  suit: ['', 'M12 2.300c-5.100 0-8.200 3.700-8.200 8.500v5.700l2.400 1.600v3h11.600v-3l2.400-1.600v-5.700c0-4.800-3.100-8.500-8.200-8.500zM7.300 9.600h9.400v4.900H7.300z'],
};

// Wide plates for the gun rack. Leave daylight through the coils, twin bores and harpoon truss.
const GUN = {
  tidebreaker: 'M1 6h4v1h13l3-3h5V2h3v2h13v2h11v2h6V6h4v7h-4v-1h-5v3h4l-3 3H41l-3-3a7 7 0 0 1-13 0h-1l-2 8h-6l2-9H6l-2 4H1z M5 9v3h3l1-3z M11 9l-1 3h2l1-3z M15 9l-1 3h3l1-3z M29 13a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0-5.6 0 M42 8v4h2V8z M46 8v4h2V8z M50 8v4h2V8z',
  hullgate: 'M2 12l15-3 3-6 3 3h4l2-2h7v1h25v4H35v2h26v4H50l-2 3H34l-3-3h-8l-2 8h-6l2-9-4 1-10 7H2z M23 10a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0 M6 13v3l6-4z',
  deepline: 'M1 6h3v2h10l2-2h5V4h-5V1h14v3h-5v2h6v1h19v2h5l-2-5 11 6-11 6 2-5h-5v3H35v7h-4v-7H20l-1 8h-5l1-9H4v3H1z M5 10v1h8v-1z M31 9l3 3 3-3z M37 12h6l-3-3z M43 9l3 3 3-3z',
};

export function glyph(name, cls = '') {
  if (GUN[name]) return `<svg class="g profile ${cls}" viewBox="0 0 64 25" aria-hidden="true"><path class="s" d="${GUN[name]}"/></svg>`;
  const d = G[name] || G.press, [line, solid] = Array.isArray(d) ? d : [d, ''];
  return `<svg class="g ${cls}" viewBox="0 0 24 24" aria-hidden="true">${line && `<path d="${line}"/>`}${solid && `<path class="s" d="${solid}"/>`}</svg>`;
}
export const stamp = (name) => `<div class="stamp">${glyph(name)}</div>`;

// Paired porcelain cheeks with an exposed molten seam. The seam drains as the plate cracks.
export const PLATE = `<svg viewBox="0 0 36 38">
  <path fill="#160f0c" stroke="#050909" stroke-width="2" d="M3 7L12 2H24L33 7L35 19L27 31L18 36L9 31L1 19Z"/>
  <g class="f_"><path fill="#f7591d" d="M9 10L18 4L27 10L28 21L18 34L8 21Z"/>
    <path fill="#ffe397" d="M18 8L23 17L18 28L13 17Z"/><path fill="#fffbe2" d="M17 12L20 17L18 22L16 17Z"/></g>
  <g class="shell">
    <path fill="#8faba9" d="M3 7L12 2H24L33 7L35 19L27 31L18 36L9 31L1 19ZM18 6L11 13L12 22L18 32L24 22L25 13Z" fill-rule="evenodd"/>
    <path fill="#e6e4cd" d="M3 7L12 2H24L33 7L25 13L18 6L11 13L2 17ZM2 20L11 15L11 23L16 32L8 27ZM34 20L25 15L25 23L20 32L28 27Z"/>
    <path fill="none" stroke="#fff8e5" stroke-width="1.7" d="M3 12L4 8L12 3H24L31 7"/>
    <path class="crack" d="M7 5L11 9L7 12L12 17M33 21L28 21L29 25L23 24"/>
  </g>
  <path class="x" d="M6 7L16 17L13 20L26 32M31 7L25 15L26 17L9 32"/>
</svg>`;

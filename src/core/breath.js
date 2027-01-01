/** Milliseconds of work after which the page gets a turn. */
const SPELL = 50;
let last = 0;

/** For long work while loading: `await breath()` between its steps lets the page draw and answer, but only when it is due. */
export async function breath() {
  if (performance.now() - last < SPELL) return;
  await new Promise((r) => setTimeout(r));
  last = performance.now();
}

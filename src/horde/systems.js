/**
 * Access to the other systems that never yields undefined. A system may be missing on a bench or not loaded yet, so
 * every optional call can be written as `S.vfx.muzzle?.(...)`.
 */
const NONE = Object.freeze({ stub: true });
export const systemsOf = (ctx) => new Proxy({}, { get: (_, name) => ctx.systems[name] || NONE });
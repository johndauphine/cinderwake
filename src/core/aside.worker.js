/** The second thread of aside.js: one job, then it ends. */
const buffers = (v) => (ArrayBuffer.isView(v) ? [v.buffer] : v instanceof ImageBitmap ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(buffers) : []);

onmessage = async ({ data: { module, name, args } }) => {
  try {
    const out = await (await import(module))[name](...args);
    postMessage({ out }, [...new Set(buffers(out))]);
  } catch (e) { postMessage({ error: String(e) }); }
};

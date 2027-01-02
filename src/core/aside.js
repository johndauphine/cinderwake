/**
 * Runs a function of another module on a second thread, so that the page stays free meanwhile.
 *
 * The module must do pure number work or draw on an OffscreenCanvas: no three, no document, no state that matters later.
 * Arguments are copied; typed arrays and bitmaps in the result are handed over without a copy. Without a second thread the
 * function runs here, with the same result.
 */
const direct = async (module, name, args) => (await import(module))[name](...args);

/** aside(new URL('./file.js', import.meta.url).href, 'name of its export', ...arguments) */
export function aside(module, name, ...args) {
  return new Promise((resolve, reject) => {
    const here = () => direct(module, name, args).then(resolve, reject);
    let worker;
    try { worker = new Worker(new URL('./aside.worker.js', import.meta.url), { type: 'module' }); } catch { here(); return; }
    worker.onmessage = ({ data }) => { worker.terminate(); if ('out' in data) resolve(data.out); else here(); };
    worker.onerror = (e) => { e.preventDefault(); worker.terminate(); here(); };
    worker.postMessage({ module, name, args });
  });
}

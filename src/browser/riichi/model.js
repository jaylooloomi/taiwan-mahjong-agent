// @ts-check
/** 在瀏覽器裡載入模型版要用的檔案。選了模型版才會載入，不選就完全不碰。檔案很大，所以放在網頁外面，要從伺服器開 */
/** @typedef {import('../../ai/riichi/model/bot.js').Engine} Engine */

const RUNTIME = 'vendor/onnxruntime-web/', MODEL = 'models/mortal-s42/model.onnx';
/** @type {Promise<Engine>|null} */
let loading = null;

/** @returns {Promise<void>} */
const script = (/** @type {string} */ src) => new Promise((ok, no) => {
  const e = document.createElement('script');
  e.src = src; e.onload = () => ok(); e.onerror = () => { e.remove(); no(new Error(`讀不到 ${src}`)); };
  document.head.append(e);
});

/** @returns {Promise<Engine>} */
async function open() {
  if (location.protocol === 'file:' || location.protocol === 'data:') throw new Error('直接點開網頁檔讀不到模型，請用 node scripts/open.js 日麻沙盒 開');
  if (!('ort' in globalThis)) await script(`${RUNTIME}ort.wasm.min.js`);
  const { ort } = /** @type {any} */ (globalThis);
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = true; // 在背景算，牌桌的動畫才不會停
  ort.env.wasm.wasmPaths = new URL(RUNTIME, document.baseURI).href;
  const got = await fetch(MODEL);
  if (!got.ok) throw new Error(`讀不到 ${MODEL}（${got.status}）`);
  const session = await ort.InferenceSession.create(new Uint8Array(await got.arrayBuffer()), { executionProviders: ['wasm'] });
  return { async run(obs, mask) { return (await session.run({ obs: new ort.Tensor('float32', obs, [1, 1012, 34]), mask: new ort.Tensor('bool', mask, [1, 46]) })).q.data; } };
}

/** 載入一次就一直用；失敗的話下次再選會重試 */
export function loadModel() { return loading ??= open().catch((e) => { loading = null; throw e; }); }

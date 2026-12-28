// 在 Node 裡跑 models/mortal-s42 的模型，給 ModelBot 用。跟瀏覽器用同一份執行元件。
import { readFileSync } from 'node:fs';
import { ModelBot, oneAtATime } from '../../../src/ai/riichi/model/bot.js';
import * as ort from '../../../vendor/onnxruntime-web/ort.wasm.min.mjs';

const at = (/** @type {string} */ p) => new URL(`../../../${p}`, import.meta.url);
/** @returns {Promise<import('../../../src/ai/riichi/model/bot.js').Engine>} */
export async function loadEngine() {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = at('vendor/onnxruntime-web/').href;
  ort.env.wasm.wasmBinary = readFileSync(at('vendor/onnxruntime-web/ort-wasm-simd-threaded.wasm'));
  const session = await ort.InferenceSession.create(readFileSync(at('models/mortal-s42/model.onnx')), { executionProviders: ['wasm'] });
  return oneAtATime({ async run(obs, mask) { return (await session.run({ obs: new ort.Tensor('float32', obs, [1, 1012, 34]), mask: new ort.Tensor('bool', mask, [1, 46]) })).q.data; } });
}
export const createModelBot = async () => new ModelBot(await loadEngine());

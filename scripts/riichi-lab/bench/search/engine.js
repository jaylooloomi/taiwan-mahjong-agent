// 量結果時用的模型引擎：有裝 onnxruntime-node（setup/ort.sh）就用它，並把同時要算的題目合成一批；沒裝就用 repo 內建的 wasm 版。
// 同一份權重，分數差在 0.00001 以內。實際打法和計時不靠這個。
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXT } from '../entrants.js';
import { loadEngine } from '../model-engine.js';

const BATCH = 16, OBS = 1012 * 34, ACTIONS = 46;
export async function loadFast() {
  const dir = join(EXT, 'ort');
  if (!existsSync(join(dir, 'node_modules/onnxruntime-node'))) return Object.assign(await loadEngine(), { kind: 'wasm' });
  const ort = createRequire(`${dir}/`)('onnxruntime-node');
  const session = await ort.InferenceSession.create(fileURLToPath(new URL('../../../../models/mortal-s42/model.onnx', import.meta.url)), { intraOpNumThreads: 1, interOpNumThreads: 1 });
  let queue = [], busy = false;
  const pump = async () => {
    busy = true;
    while (queue.length) {
      const jobs = queue.splice(0, BATCH), n = jobs.length, obs = new Float32Array(n * OBS), mask = new Uint8Array(n * ACTIONS);
      jobs.forEach((j, i) => { obs.set(j.obs, i * OBS); mask.set(j.mask, i * ACTIONS); });
      try {
        const { data } = (await session.run({ obs: new ort.Tensor('float32', obs, [n, 1012, 34]), mask: new ort.Tensor('bool', mask, [n, ACTIONS]) })).q;
        jobs.forEach((j, i) => j.ok(data.slice(i * ACTIONS, (i + 1) * ACTIONS)));
      } catch (e) { for (const j of jobs) j.bad(e); }
    }
    busy = false;
  };
  return { kind: 'native', run: (obs, mask) => new Promise((ok, bad) => { queue.push({ obs, mask, ok, bad }); if (!busy) { busy = true; setImmediate(pump); } }) };
}

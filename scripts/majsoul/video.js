// Each header carries the sample timestamp, presence flag and centre-panel score.
export async function* videoFrames(input) {
  const width = 929, height = 1022, size = 523 * width * 4;
  let buf = Buffer.alloc(12), used = 0, meta;
  for await (const chunk of input) {
    for (let at = 0; at < chunk.length;) {
      const n = chunk.copy(buf, used, at, at + buf.length - used);
      at += n;
      used += n;
      if (used < buf.length) continue;
      used = 0;
      if (!meta) {
        const ms = buf.readUInt32LE();
        meta = { file: String(ms).padStart(10, '0') + 'ms', ms, score: buf.readFloatLE(8) };
        if (buf.readUInt32LE(4)) {
          buf = Buffer.allocUnsafe(size);
          continue;
        }
        yield meta;
      } else {
        const data = Buffer.alloc(width * height * 4);
        buf.copy(data, width * 294 * 4);
        yield { ...meta, img: { width, height, data, video: true } };
      }
      meta = null;
      buf = Buffer.alloc(12);
    }
  }
  if (used || meta) throw Error('影片畫面資料不完整');
}

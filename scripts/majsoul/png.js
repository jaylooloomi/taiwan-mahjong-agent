import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { loadPng as generic } from '../../platform/png.js';

// capture-majsoul.js 寫出的固定尺寸、單一 IDAT、未濾波 RGBA。
// 其他編碼一律走原來的讀圖工具，兩個沙盒均不載入這個模組。
export function loadPng(path) {
  const buf = readFileSync(path);
  const width = 929, height = 1022, stride = width * 4;
  if (buf.length < 57 || buf.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
      buf.toString('ascii', 12, 16) !== 'IHDR' || buf.readUInt32BE(16) !== width ||
      buf.readUInt32BE(20) !== height || buf.toString('hex', 24, 29) !== '0806000000' ||
      buf.toString('ascii', 37, 41) !== 'IDAT' || buf.readUInt32BE(33) + 57 !== buf.length) return generic(path);
  const size = height * (stride + 1);
  const raw = inflateSync(buf.subarray(41, -16), { maxOutputLength: size });
  if (raw.length !== size) throw Error('截圖資料不完整');
  const data = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    if (raw[start]) return generic(path);
    data.set(raw.subarray(start + 1, start + 1 + stride), y * stride);
  }
  return { width, height, data };
}

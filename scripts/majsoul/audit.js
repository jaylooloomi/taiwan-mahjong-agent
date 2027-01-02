import { seats } from './track.js';

// 人工標註與辨識結果分開，逐格比較。位置偏移造成的後續錯位也會計錯。
export function audit(pairs) {
  const files = new Set(), errors = [];
  const counts = Object.fromEntries(['hand','buttons','rivers','melds','indicators'].map(k =>
    [k, { total: 0, wrong: 0, missing: 0, extra: 0 }]));
  for (const [label, frame] of pairs) {
    const { file } = label;
    if (!file || files.has(file)) throw Error('截圖缺名或重複 ' + file);
    files.add(file);
    function compare(field, expected, actual, seat) {
      if (!Array.isArray(expected) || expected.some(v => !v || typeof v !== 'string')) {
        throw Error('標註不完整 ' + [file, field, seat].join(' '));
      }
      const c = counts[field];
      const n = Math.max(expected.length, actual?.length ?? 0);
      c.total += n;
      for (let i = 0; i < n; i++) {
        const want = expected[i], got = actual?.[i];
        if (want && want === got) continue;
        const type = !want ? 'extra' : !got ? 'missing' : 'wrong';
        c[type]++;
        errors.push({ file, field, seat, i, type, want, got });
      }
    }
    if (!label.hand?.length || !label.indicators?.length || !label.buttons?.length ||
        !Object.hasOwn(label, 'draw')) throw Error('缺少手牌、摸牌、操作或指示牌 ' + file);
    compare('hand', label.hand, frame.hand?.map(t => t.code) ?? frame.visibleSlots);
    compare('hand', label.draw === null ? [] : [label.draw], frame.draw ? [frame.draw.code] : [], 'draw');
    compare('buttons', label.buttons, [frame.actions.phase, ...frame.actions.buttons.map(b => b.type)]);
    compare('indicators', label.indicators, frame.indicators);
    for (const seat of seats) {
      compare('rivers', label.rivers?.[seat], frame.rivers?.[seat]?.map(t =>
        t.code && (t.riichi ? '*' : '') + t.code), seat);
      compare('melds', label.melds?.[seat], frame.melds?.[seat]?.flatMap(m =>
        m.tiles.map((code, i) => [m.kong ?? m.type, m.from, i === m.called ? '*' + code : code].join('/'))), seat);
    }
  }
  for (const c of Object.values(counts)) {
    c.accuracy = c.total ? (c.total - c.wrong - c.missing - c.extra) / c.total : null;
  }
  const meetsRates = files.size >= 200 && Object.entries(counts).every(([k,c]) =>
    c.accuracy >= (['hand','buttons'].includes(k) ? 1 : 0.995));
  return { frames: files.size, counts, meetsRates, errors };
}

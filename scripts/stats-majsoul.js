import fs from 'node:fs';
const base = 'output/tenA/';
for (let i = 1; i <= 10; i++) {
  if (!fs.existsSync(base + i + '.log')) break;
  const rows = fs
    .readFileSync(base + i + '.log', 'utf8')
    .trim()
    .split('\n')
    .flatMap((l) => {
      try {
        return [JSON.parse(l)];
      } catch {
        return [];
      }
    });
  const v = rows.filter((r) => r.verified).map((r) => r.verified);
  const n = (f) => rows.filter(f).length;
  console.log(
    i,
    n((r) => r.folder),
    n((r) => r.action),
    v.length,
    v.filter((a) => a.type === 'win').length,
    v.filter((a) => a.source === 'fallback').length,
    v.filter((a) => a.estimates?.length).length,
    n((r) => r.blocked),
    n((r) => r.via),
    n((r) => r.paused),
    rows.at(-1)?.stop,
  );
}

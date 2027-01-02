// 從每家的右端往左，* 為橫放的牌，+ 為加槓疊上的牌。
import { inferGroup } from './faces.js';
import { existsSync } from 'node:fs';
import { loadPng } from './png.js';
const seats = ['self','right','opposite','left'];
const specs = [
  [
    [[761,729,883,795], [180,'*7p 5p 6p'], [710,'*4s 3s 5s'], [1510,'*7p 6p 8p']],
    [[643,729,761,795], [790,'P P *P'], [850,'P P *P +P']],
    [[530,751,643,795]],
  ], [
    [[722,309,774,360], [120,'*8s 6s 7s'], [400,'7m 7m *7m'], [960,'*8p 6p 7p'], [1630,'8p 8p *8p']],
    [[725,360,792,410], [180,'*2p 2p 2p'], [450,'*9p 7p 8p'], [630,'2m 2m *2m'], [670,'2m 2m *2m +2m'], [1100,'*4m 2m 3m']],
    [[752,411,808,473], [850,'*4s 2s 3s'], [260,'*5m 6m 7m'], [262,'*5m 6m 7m']],
    [[774,474,824,537]],
  ], [
    [[189,310,269,335], [380,'C *C C'], [710,'*C C C'], [1035,'*8s 6s 7s'], [1510,'8s 8s *8s']],
    [[269,310,345,335], [420,'0p *5p 5p'], [850,'7m *7m 7m'], [1055,'*3s 4s 5s'], [1630,'F F *F']],
    [[345,310,421,335], [450,'2p *2p 2p'], [1100,'*2s 2s 2s']],
    [[421,310,498,335], [1130,'*C C C']],
  ], [
    [[30,662,104,757], [180,'8p *8p 8p'], [470,'P P *P']],
    [[59,580,137,662], [1298,'4m 4m *4m'], [1380,'4m 4m *4m +4m']],
    [[82,506,146,578]],
  ],
];
// 大明槓會改變後續副露的起點
const wide = {
  right: [[[722,309,783,380], [1380,'7s *7s 7s 7s']], [[742,381,791,433]]],
  left: [
    [[30,636,104,757], [550,'*1s 1s 1s 1s']],
    [[70,560,133,636], [620,'2p 2p *2p']],
    [[91,490,155,560], [850,'9p *9p 9p']],
    [[114,428,175,490]],
  ],
};

function parse(label, seat) {
  const raw = label.split(' '), called = raw.findIndex(t => t.startsWith('*'));
  const tiles = raw.map(t => t.replace(/^[*+]/, ''));
  const type = tiles.length === 4 ? 'kong' : new Set(tiles.map(t => t.replace(/^0/, '5'))).size === 1 ? 'pong' : 'chow';
  const from = (seat + (called === 0 ? 3 : called === 1 ? 2 : 1)) % 4;
  return { type, tiles, called, from, ...(type === 'kong' ? { kong: label.includes('+') ? 'added' : 'exposed' } : {}) };
}
// 同時核對筆畫與白色牌面，區別白板、空桌與加槓的高度。
function sample(img, [x0,y0,x1,y1]) {
  const data = new Uint8Array((x1-x0)*(y1-y0)*2);
  let p = 0, white = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * img.width + x) * 4;
    let r = img.data[i], g = img.data[i+1], b = img.data[i+2];
    // 反轉滑鼠指向同種牌時的藍色高亮。
    if (b > 150 && Math.abs(r-b*137/216)<15 && Math.abs(g-b*185/216)<12) {
      r *= 223/137;
      g *= 223/185;
    }
    if (Math.min(r,g,b) > 160 && Math.max(r,g,b)-Math.min(r,g,b) < 30 ||
        img.video && r > 168 && g > 135 && b > 135 && r > g && r > b) white++;
    data[p++] = Math.max(0, Math.min(220, (r+g+b)/3) - 90);
    data[p++] = Math.max(0, Math.min(200, 70 + r - g));
  }
  return { data, white };
}

function train(load, path, seat) {
  return path.map(([rect, ...examples]) => ({
    rect, refs: examples.map(([i, label]) => ({ ...sample(load(i), rect), meld: parse(label, seat) })),
  }));
}

export function trainMelds(load) {
  const model = specs.map((path, i) => [
    train(load, path, i), ...(wide[seats[i]] ? [train(load, wide[seats[i]], i)] : []),
  ]);
  // 第二場的局部牌面樣本。大明槓在第二組時，第三組的起點也要移動。
  const dir = 'output/majsoul/2027-01-01T18-10-06.433Z/';
  const extra = [
    [1,'25-19.170','*4s 5s 6s'],
    [2,'25-15.156','*8s 7s 9s'],
    [2,'27-53.281','6p *6p 6p'],
    [3,'27-53.505','*3m 3m 3m'],
    [3,'15-51.474','8p 8p *8p'],
  ];
  for (const [seat,time,label] of extra) {
    const file = dir + '2027-01-01T18-' + time + 'Z.png';
    if (!existsSync(file)) continue;
    const slot = model[seat][0][0];
    slot.refs.push({ ...sample(loadPng(file), slot.rect), meld: parse(label, seat) });
  }
  const kong = dir + '2027-01-01T18-16-50.026Z.png';
  if (existsSync(kong)) {
    const img = loadPng(kong);
    model[3].push(train(() => img, [
        [[30,662,104,757], [0,'8p 8p *8p']],
        [[59,554,137,662], [0,'*E E E E']],
        [[91,490,155,554]],
    ], 3));
  }
  // 同一座位和組次共用局部比對，沒有這場截圖時仍可使用其他範本。
  const additional = [
    ['19-48-31.814', 3, '5p 0p *5p'],
    ['19-54-01.153', 3, '*E E E'],
    ['19-54-01.153', 1, '9p *9p 9p', 'N N *N'],
    ['19-58-12.454', 3, '*3m 3m 3m', 'E E *E'],
    ['19-58-12.454', 2, '2m 2m *2m'],
    ['19-58-12.454', 1, '4s 4s *4s'],
    ['20-02-53.922', 3, '2p 2p *2p', '*5m 3m 4m'],
    ['20-02-53.922', 2, '*4p 5p 6p'],
    ['20-07-17.327', 3, '8m *8m 8m', '4p *4p 4p', '*S S S'],
    ['20-07-17.327', 1, '*8s 7s 9s'],
  ];
  for (const [time, seat, ...labels] of additional) {
    const file = 'output/majsoul/2027-01-01T19-43-56.794Z/2027-01-01T' + time + 'Z.png';
    if (!existsSync(file)) continue;
    const img = loadPng(file);
    labels.forEach((label, index) => {
      const slot = model[seat][0][index];
      slot.refs.push({ ...sample(img, slot.rect), meld: parse(label, seat) });
    });
  }
  return model;
}

// 影片的壓縮及牌背配色與截圖不同，分開載入局部樣本。
function videoMelds(model) {
  const paths = model.map(groups => groups.map(path =>
    path.map(slot => ({ rect: slot.rect, refs: [...slot.refs] }))));
  // Use settled practice frames only. Keep the shifting call animation unknown.
  for(const [capture,seat,...labels] of [
    ['1798877391533/0',0,'*4p 3p 5p','6m *6m 6m'],
    ['1798877726558/0',0,'*3m 1m 2m'],
    ['1798877843354/134',0,'E *E E','*8p 6p 7p'],
    ['1798878293550/77',3,'*8s 6s 7s'],
    ['1798878293550/171',1,'*3s 1s 2s','*4m 5m 6m'],
  ]) {
    const file='output/practice-'+capture+'.png';
    if(!existsSync(file)) continue;
    const img={...loadPng(file),video:true};
    labels.forEach((label,i)=>{
      const slot=paths[seat][0][i];
      slot.refs.push({...sample(img,slot.rect),meld:parse(label,seat)});
    });
  }
  for (const [n,seat,...labels] of [
    [55,0,'*7s 5s 6s'], [55,2,'*7p 6p 8p','*E E E'],
    [239,0,'N N *N'], [239,1,'*8s 6s 7s'],
    [780,2,'*4p 3p 5p','E'],
  ]) {
    const file='output/practice-1798876216244/'+n+'.png';
    if(!existsSync(file)) continue;
    const img={...loadPng(file),video:true};
    labels.forEach((label,i)=>{
      const slot=paths[seat][0][i];
      const meld=label.includes(' ')?parse(label,seat):
        {type:'kong',kong:'concealed',tiles:['back',label,label,'back'],called:null,from:null};
      slot.refs.push({...sample(img,slot.rect),meld});
    });
  }
  const samples = [
    ['BV1BUwcz4EkU-20270102-050736-529155', [
      [3500, 1, '*2s 3s 4s', '*6p 7p 8p'],
      [3500, 3, '1m 1m *1m +1m', '*7m 7m 7m', '*F F F +F'],
      [165500, 3, 'P *P P'],
      [165500, 1, '*6s 6s 6s', '2p 2p *2p'],
      [173500, 1, '*6s 6s 6s', '2p 2p *2p'],
      [236000, 0, '*2m 1m 3m'],
    ]],
    ['BV1d9UNBhEWN-20270102-050736-530597', [
      [140000, 1, '*2s 2s 2s'],
      [140000, 2, '*9p 7p 8p'],
      [172000, 0, '*0s 3s 4s'],
      [255500, 2, '*8p 8p 8p 8p'],
      [254000, 0, '*0s 3s 4s', '*7s 6s 8s'],
    ]],
    ['BV1Ph411o7W8-20270102-050838-774628', [
      [49000, 1, '*7p 7p 7p'],
      [61000, 1, '*7p 7p 7p', 'C'],
    ]],
    ['BV1pv411C7rq-20270102-050736-504845', [
      [59000, 2, '*S S S'],
      [59000, 1, '8p 8p *8p'],
      [95000, 1, '8p 8p *8p'],
      [119000, 0, 'F', '2p', '1p'],
    ]],
  ];
  for (const [dir, examples] of samples) {
    const base = 'output/majsoul-video/' + dir;
    if (!existsSync(base + '/summary.json')) continue;
    for (const [ms, seat, ...labels] of examples) {
      const file = base + '/review/' + String(ms).padStart(10, '0') + 'ms.png';
      if (!existsSync(file)) continue;
      const img = loadPng(file);
      img.video = true;
      labels.forEach((label, i) => {
        const concealed = !label.includes(' ');
        const meld = concealed
          ? { type:'kong', kong:'concealed', tiles:['back',label,label,'back'], called:null, from:null }
          : parse(label, seat);
        // A fourth face shifts the following group by one tile width.
        if (seat === 2 && !i && meld.kong === 'exposed') {
          const rect = [189,310,293,335];
          paths[seat].push([
            { rect, refs: [{ ...sample(img,rect), meld }] },
            { rect:[293,310,369,335], refs:[] },
          ]);
          return;
        }
        const slot = paths[seat][0][i];
        const rect = concealed && seat === 0 ? [745 - 138*i, 750, 883 - 138*i, 795] : slot.rect;
        slot.refs.push({ ...sample(img, rect), meld, rect });
      });
    }
  }
  return paths;
}

function sequence(img, path, seat, faces) {
  const melds = [];
  let total = 0;
  for (const { rect, refs } of path) {
    const concealed = seat === 0 && melds[0]?.kong === 'concealed';
    const area = concealed ? refs.find(r => r.meld.kong === 'concealed')?.rect : rect;
    if (!area) return null;
    const { data, white } = sample(img, area);
    const [x,y,x1,y1] = area;
    const minWhite = img.video ? [0.15, 0.18, 0.21, 0.2] : [0.15, 0.22, 0.23, 0.21];
    if (white < (x1-x)*(y1-y) * minWhite[seat]) break;
    let best = Infinity, match;
    for (const ref of refs) {
      if (seat === 0 && melds.length && concealed !== (ref.meld.kong === 'concealed')) continue;
      const part = ref.rect && ref.rect !== area ? sample(img, ref.rect) : { data, white };
      if (Math.abs(part.white - ref.white) > ref.white * 0.22) continue;
      let error = 0;
      for (let i = 0; i < part.data.length; i++) error += Math.abs(part.data[i] - ref.data[i]);
      error /= ref.white;
      if (error < best) { best = error; match = ref.meld; }
    }
    if (!match || best > 26) {
      if (!faces || concealed) return null;
      const start = melds.reduce((n,m) => n + (m.kong === 'exposed' ? 4.35 : 3.35), 0);
      match = inferGroup(img, seat, start, faces);
      if (!match) return null;
      best = 26;
    }
    total += best;
    melds.push(match);
  }
  return { melds, total };
}

export function readMelds(img, model, faces) {
  if (img.width !== 929 || img.height !== 1022) return { unknown: 'layout' };
  if (img.video) model = model.video ??= videoMelds(model);
  return Object.fromEntries(seats.map((seat, i) => {
    const paths = model[i].map(path => sequence(img, path, i))
      .filter((result,index) => result && (!img.video || i !== 2 || !index || result.melds.length));
    if (!paths.length && faces) {
      const inferred = sequence(img, model[i][0], i, faces);
      if (inferred) paths.push(inferred);
    }
    paths.sort((a,b) => b.melds.length - a.melds.length || a.total - b.total);
    return [seat, paths[0]?.melds ?? null];
  }));
}

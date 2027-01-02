// @ts-check
/** 日麻沙盒的瀏覽器入口：接上牌局流程、畫布、滑鼠、聲音和設定。主控台可以用 window.riichi */
import { BOT_STYLE_NAMES, createBot } from '../../ai/riichi/bots.js';
import { ModelBot, oneAtATime } from '../../ai/riichi/model/bot.js';
import { AudioEngine } from '../../audio/engine.js';
import { kindOf } from '../../core/tiles.js';
import { DEFAULT_OPTIONS, RiichiTable } from '../../runtime/riichi/table.js';
import { adviceView } from '../../view/riichi/advice.js';
import { HEIGHT, WIDTH, buildScene, hitAt } from '../../view/riichi/scene.js';
import { RiichiPainter } from '../../view/riichi/painter.js';
import { loadModel } from './model.js';
import { preferences, shortcut, switches } from './controls.js';

const $ = (/** @type {string} */ id) => /** @type {any} */ (document.getElementById(id));
import { DEFAULT_RULES } from '../../core/riichi/rules.js';
const STORE = 'riichi-sandbox';
/** 記得上次的設定；讀不到（無痕、file://）就用預設 */
function load() { try { return JSON.parse(localStorage.getItem(STORE) ?? '{}') ?? {}; } catch { return {}; } }
const saved = load(), params = new URLSearchParams(location.search);
const settings = { speed: 1, timer: true, rounds: 2, sound: true, opponent: 'standard', helper: 'standard', advice: false, ...saved };
/** 選單：規則型的幾種，和模型版 */
const MODEL = 'model', KINDS = /** @type {Record<string, string>} */ ({ ...BOT_STYLE_NAMES, [MODEL]: '模型版' });
if (!Object.hasOwn(KINDS, settings.opponent)) settings.opponent = 'standard';
if (!Object.hasOwn(KINDS, settings.helper)) settings.helper = 'standard';
function save() { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* 存不了就算了 */ } }

const audio = new AudioEngine({ settings: { music: false, sfx: settings.sound, voice: settings.sound } });
const painter = new RiichiPainter($('table'));
const PAN = [0, 0.6, 0, -0.6], SAY = /** @type {Record<string,string>} */ ({ chow: '吃', pong: '碰', kong: '槓', concealedKong: '槓', addedKong: '槓' });
let dirty = true;

/** 牌局事件 → 聲音 @param {any[]} events */
function sounds(events) {
  for (const e of events) {
    const pan = PAN[e.seat] ?? 0, play = (/** @type {string} */ n, o = {}) => audio.play(n, { pan, ...o });
    if (e.type === 'handStart') play('deal');
    else if (e.type === 'draw' && e.seat === 0) play('draw');
    else if (e.type === 'ready') { play('ready'); audio.speak('立直', { seat: e.seat }); }
    else if (e.type === 'discard') play('discard');
    else if (SAY[e.type]) { play('callout'); audio.speak(SAY[e.type], { seat: e.seat }); }
    else if (e.type === 'win') { play(e.data.winType === 'tsumo' ? 'tsumo' : 'fanfare'); audio.speak(e.data.winType === 'tsumo' ? '自摸' : '和', { seat: e.seat }); }
    else if (e.type === 'exhaustiveDraw') play('drawGame');
  }
}

/** 模型載入好了才有 @type {import('../../ai/riichi/model/bot.js').Engine|null} */
let engine = null;
/** 第 0 個替你打、給你建議；另外三家是對手。模型還沒載入好的先用標準 */
function lineup() { return [settings.helper, settings.opponent, settings.opponent, settings.opponent].map((kind) => (kind !== MODEL ? createBot(kind) : engine ? new ModelBot(engine) : createBot('standard'))); }

/** @param {string} text */
function notice(text) { $('notice').textContent = text; $('notice').hidden = !text; }

/** 照設定換人；要用模型就先載入，載入不了就說清楚並改回標準 */
async function seat() {
  if (!engine && [settings.helper, settings.opponent].includes(MODEL)) {
    notice('模型載入中（約 60 MB）……');
    try { engine = oneAtATime(await loadModel()); notice(''); } catch (e) {
      console.error(e);
      if (settings.helper === MODEL) settings.helper = 'standard';
      if (settings.opponent === MODEL) settings.opponent = 'standard';
      notice(`模型版載入失敗，已改用規則型「標準」。原因：${/** @type {any} */ (e)?.message ?? e}`);
      sync();
    }
  }
  table.bots = lineup();
}

const table = new RiichiTable({
  bots: lineup(), options: { ...DEFAULT_OPTIONS, ...preferences(saved), speed: settings.speed, timer: settings.timer, advice: settings.advice },
  onChange: () => { dirty = true; }, onEvents: sounds, onError: (e) => { $('error').textContent = `程式出錯：${e?.message ?? e}`; $('error').hidden = false; console.error(e); },
});

// ---------------------------------------------------------------- 畫面
/** 滑鼠在哪（邏輯座標） @type {{x:number, y:number}|null} */
let mouse = null;
/** @type {ReturnType<typeof buildScene>|null} */
let scene = null;

function resize() {
  const box = $('stage').getBoundingClientRect(), width = Math.max(320, Math.min(box.width, (box.height * WIDTH) / HEIGHT));
  painter.resize(width, globalThis.devicePixelRatio || 1);
  dirty = true;
}

/** 指著哪一張、打掉它聽什麼；沒指著就看現在聽什麼 @param {any} f */
function pointed(f) {
  const act = mouse && scene ? hitAt(scene.hits, mouse.x, mouse.y) : null, tile = act?.type === 'tile' ? act.tile : null, mine = f?.obs.seats[0];
  const turn = f?.ask?.req.kind === 'turn';
  const waits = !f || f.over ? null : tile !== null && turn && act.ok ? table.waitsAfter(tile) : mine.drawn === null ? table.waitsAfter(null) : mine.ready.declared ? table.waitsAfter(mine.drawn) : null;
  return { hover: tile, hoverKind: tile === null ? null : kindOf(tile), waits, act };
}

/** 建議欄下面的說明 */
const HELP = { rule: $('advice-help').textContent, model: '分數是模型對每個選擇的評價，越高越好，只能跟同一次的其他選擇比。模型不會說理由，也沒有放槍率。只用你看得到的牌。' };
/** 正在顯示的建議 @type {any} */
let shown = null;
/** 右邊那一欄：輪到你時更新；打完之後留著變暗，方便回頭看 @param {any} a */
function showAdvice(a) {
  $('advice').classList.toggle('past', !a);
  $('advice-head').textContent = a || !shown ? '打牌建議' : '打牌建議（上一手）';
  if (!a || a === shown) return;
  shown = a;
  const v = adviceView(a), cell = (/** @type {string} */ tag, /** @type {string} */ text, name = '') => { const e = document.createElement(tag); e.textContent = text; e.className = name; return e; };
  $('advice-title').textContent = v.title;
  $('advice-help').textContent = a.model ? HELP.model : HELP.rule;
  $('advice-note').textContent = v.note;
  $('advice-cols').replaceChildren(...(v.rows.length ? v.head : []).map((t) => cell('th', t)));
  $('advice-rows').replaceChildren(...v.rows.map((r) => {
    const tr = document.createElement('tr');
    tr.className = r.best ? 'best' : '';
    tr.title = r.detail;
    tr.append(cell('td', r.name, r.suit), cell('td', r.score), cell('td', r.rate, r.risky ? 'risky' : ''), cell('td', r.shape || r.detail));
    return tr;
  }));
}

/** 打開或關掉建議欄：牌桌的大小會跟著變 */
function layoutAdvice() {
  $('advice').hidden = !settings.advice;
  document.body.classList.toggle('advised', settings.advice);
  if (!settings.advice) shown = null;
  else if (!shown) { $('advice-title').textContent = '輪到你時顯示'; $('advice-note').textContent = ''; $('advice-cols').replaceChildren(); $('advice-rows').replaceChildren(); }
  resize();
}

function paint() {
  const f = table.frame();
  // 有東西在動才重畫：輪到誰的燈、箭頭、喊字、飛牌一直在動，所以牌局中每次都畫
  if (f && (dirty || !f.screen)) {
    const ui = pointed(f);
    scene = buildScene(f, ui);
    painter.draw(scene);
    showAdvice(f.advice);
    painter.canvas.style.cursor = ui.act && (ui.act.type !== 'tile' || ui.act.ok) ? 'pointer' : 'default';
    dirty = false;
  }
  requestAnimationFrame(paint);
}

// ---------------------------------------------------------------- 滑鼠、鍵盤
/** @param {PointerEvent} e */
function spot(e) { const r = painter.canvas.getBoundingClientRect(); return { x: ((e.clientX - r.left) * WIDTH) / r.width, y: ((e.clientY - r.top) * HEIGHT) / r.height }; }

/** @param {any} act */
function perform(act) {
  if (!act) return false;
  if (act.type === 'tile') return table.discard(act.tile);
  if (act.type === 'press') return table.press(act.id);
  if (act.type === 'choose') return table.choose(act.n);
  if (act.type === 'next') return table.next();
  if (act.type === 'toggle' && switches.includes(act.key)) {
    const key=/** @type {typeof switches[number]} */ (act.key);
    settings[key]=!table.options[key];
    table.set({[key]:settings[key]});
    $(key).checked=settings[key];
    save();
    return true;
  }
  return false;
}

painter.canvas.addEventListener('pointermove', (e) => { mouse = spot(e); dirty = true; });
painter.canvas.addEventListener('pointerleave', () => { mouse = null; dirty = true; });
painter.canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  audio.unlock();
  mouse = spot(e);
  // 用現在的畫面判斷：按鈕可能剛出現或剛消失
  const f = table.frame();
  if (f) perform(hitAt(buildScene(f, {}).hits, mouse.x, mouse.y));
  if (e.pointerType !== 'mouse') mouse = null;
  dirty = true;
});
addEventListener('resize', resize);
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (!$('panel').hidden) {
    if (e.key==='Escape') { $('panel').hidden=true; $('gear').focus(); }
    return;
  }
  if (e.target!==$('gear') && /INPUT|SELECT|BUTTON|SUMMARY/.test(/** @type {any} */ (e.target).tagName)) return;
  if (e.target===$('gear') && (e.key==='Enter' || e.key===' ')) return;
  if (e.key==='Enter' || e.key===' ') { if (table.next()) e.preventDefault(); return; }
  if (perform(shortcut(e.key,table.ask))) e.preventDefault();
});

// ---------------------------------------------------------------- 設定
function sync() {
  for (const key of switches) $(key).checked=table.options[key];
  $('speed').value = String(settings.speed); $('timer').checked = settings.timer; $('sound').checked = settings.sound; $('rounds').value = String(settings.rounds);
  $('opponent').value = settings.opponent; $('helper').value = settings.helper; $('advise').checked = settings.advice;
  $('peek').checked = table.options.peek; $('auto').checked = table.options.autoPlay;
}
$('gear').addEventListener('click', () => { audio.unlock(); $('panel').hidden = !$('panel').hidden; sync(); });
$('speed').addEventListener('change', () => { settings.speed = Number($('speed').value); table.set({ speed: settings.speed }); save(); });
$('timer').addEventListener('change', () => { settings.timer = $('timer').checked; table.set({ timer: settings.timer }); save(); });
$('sound').addEventListener('change', () => { settings.sound = $('sound').checked; audio.setSettings({ sfx: settings.sound, voice: settings.sound }); save(); });
for (const id of ['opponent', 'helper']) {
  for (const [value, label] of Object.entries(KINDS)) $(id).add(new Option(label, value));
  $(id).addEventListener('change', () => { settings[/** @type {'opponent'|'helper'} */ (id)] = $(id).value; save(); void seat(); });
}
$('notice').addEventListener('click', () => notice(''));
$('advise').addEventListener('change', () => { settings.advice = $('advise').checked; table.set({ advice: settings.advice }); layoutAdvice(); save(); });
$('peek').addEventListener('change', () => table.set({ peek: $('peek').checked }));
$('auto').addEventListener('change', () => table.set({ autoPlay: $('auto').checked }));
for (const key of switches) $(key).addEventListener('change', () => perform({type:'toggle',key}));
$('rounds').addEventListener('change', () => { settings.rounds = Number($('rounds').value); save(); });
$('restart').addEventListener('click', () => { start({ seed: $('seed').value.trim() || undefined }); $('panel').hidden = true; });

/** 開一場 @param {{seed?:string, rounds?:number, wallOrders?:number[][], startingDealer?:number, scores?:number[]}} [o] */
function start({ seed = `${Date.now().toString(36)}`, rounds = settings.rounds, ...rest } = {}) {
  $('error').hidden = true;
  $('seed').placeholder = `這一場：${seed}`;
  table.bots = lineup(); // 模型版記得這一場發生過的事，新的一場就換新的
  void table.play({ seed, rules: { ...settings.rules, rounds }, ...rest });
}

const ruleKeys = /** @type {const} */ (["redFives","openTanyao","ippatsu","ura","kongDora","bust","extraRound","furitenUntilDraw"]);
function configureRules(reset=false) {
  settings.rules = Object.fromEntries(ruleKeys.map(key=>{
    const value = settings.rules?.[key];
    $(key).checked = reset || typeof value!=='boolean' ? DEFAULT_RULES[key] : value;
    return [key,$(key).checked];
  }));
}
configureRules();
for (const key of ruleKeys) $(key).addEventListener('change',()=>{ settings.rules[key]=$(key).checked; save(); });
$('resetRules').addEventListener('click',()=>{ configureRules(true); save(); });

/** 給主控台、自動測試用 */
/** @type {any} */ (globalThis).riichi = { table, start, settings, scene: () => scene, state: () => table.frame(), act: perform };
layoutAdvice();
sync();
if (params.has('auto')) table.set({ autoPlay: true });
void seat().then(() => start({ seed: params.get('seed') ?? undefined, ...(params.has('rounds') ? { rounds: Number(params.get('rounds')) } : {}) }));
requestAnimationFrame(paint);

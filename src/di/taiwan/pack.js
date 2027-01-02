// @ts-check
import { BOT_STYLES, BOT_STYLE_NAMES, createBot } from '../../ai/taiwan/bots.js';
import { Match } from '../../core/taiwan/match.js';
import { createRules } from '../../core/taiwan/rules.js';
import { ScriptGuide, scriptMatchOptions, scriptSteps } from '../../core/taiwan/script.js';
import { SCRIPTS, scriptById } from '../../core/taiwan/scripts/index.js';
import { STAKES } from '../../core/taiwan/stakes.js';
import { buildWall } from '../../core/taiwan/wall.js';
import { InvariantAuditor } from '../../runtime/auditor.js';
import { ReplayModel, ReplayPlayer, coveredSpans } from '../../runtime/taiwan/replay.js';


/** 台麻頁面直接載入這一包，不經過全遊戲登記表。 */
export const TAIWAN = Object.freeze({
  id: 'taiwan', name: '台灣麻將', createRules, createMatch: (/** @type {any} */ options) => new Match(options),
  createBot, botKinds: Object.freeze(['standard', 'basic', 'random', ...Object.keys(BOT_STYLES)]),
  botStyles: BOT_STYLE_NAMES, stakes: STAKES, diceIntro: SCRIPTS['video-hand2'].intro, buildWall, createAuditor: () => new InvariantAuditor(),
  replay: Object.freeze({
    scripts: SCRIPTS, scriptById, matchOptions: scriptMatchOptions, steps: scriptSteps, coveredSpans,
    createGuide: (/** @type {any} */ script) => new ScriptGuide(script), createModel: (/** @type {any} */ script) => new ReplayModel(script), createPlayer: (/** @type {any} */ options) => new ReplayPlayer(options),
  }),
});

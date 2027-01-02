// @ts-check
/** 命令列與測試可依 game 選擇規則包。瀏覽器入口直接用 setup.js 注入單一規則包。 */
import { Container } from './container.js';
import { packOf } from './packs.js';
import { DEFAULT_GAME, configFor, registerPack, registerHeadless } from './setup.js';
export { DEFAULT_CONFIG, registerHeadless, registerRendered } from './setup.js';

/** @typedef {import('./setup.js').SandboxConfig} SandboxConfig */

/** @param {Partial<SandboxConfig>} [config] */
export function createConfig(config = {}) {
  return configFor(packOf(config.game ?? DEFAULT_GAME), config);
}

/** @param {Container} c @param {Partial<SandboxConfig>} [config] */
export function registerCore(c, config = {}) {
  return registerPack(packOf(config.game ?? DEFAULT_GAME), c, config);
}

/**
 * Node／測試用：只有無畫面模式的容器。
 * @param {Partial<SandboxConfig>} [config]
 */
export function createHeadlessContainer(config = {}) {
  const c = new Container();
  registerCore(c, { mode: 'headless', humanSeat: null, viewer: -1, ...config });
  registerHeadless(c);
  return c;
}

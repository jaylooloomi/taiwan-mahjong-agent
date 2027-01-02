// @ts-check
export const switches = /** @type {const} */ (['autoSort','autoWin','noCall','autoDrop']);

/** @param {any} saved */
export function preferences(saved) {
  return Object.fromEntries(switches.map(k => [k, typeof saved?.[k] === 'boolean' ? saved[k] : k === 'autoSort']));
}

/** @param {string} key @param {any} ask */
export function shortcut(key,ask) {
  if (!ask) return null;
  if (ask.mode !== 'main') {
    if (key === 'Escape') return {type:'press',id:'back'};
    const n=Number(key)-1;
    return ask.mode==='variants' && /^[1-9]$/.test(key) && ask.variants[n] ? {type:'choose',n} : null;
  }
  const keys=/** @type {Record<string,string>} */ ({chow:'c',pong:'p',kong:'k',ready:'r',ron:'w',tsumo:'w',pass:'escape'});
  const button=ask.buttons.find((/** @type {any} */ b)=>keys[b.id]===key.toLowerCase());
  return button ? {type:'press',id:button.id} : null;
}

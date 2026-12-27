// Loads the ORIGINAL game.js into a sandbox with a fake DOM and a virtual clock,
// so claims about the current game can be checked by running it.
// The original file is not checked in; pass its path.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const EXPORTS = [
  'CLASS_DATA', 'SPECIAL_NAMES', 'POWER_DATA', 'FORM_DATA', 'UNLOCK_SCHEDULE', 'ENEMY_ARCHETYPES', 'ORISONS',
  'DUNGEON_ENEMIES', 'WAVE_COMPOSITIONS', 'Character', 'gameState', 'calculateEnemyStats', 'generateEnemiesForWave',
  'calculatePhysicalDamage', 'calculateSpellbladeDamage', 'calculateMagicDamage', 'calculateOrisonDamage',
  'calculateHealing', 'calculateHeal1Amount', 'applyStatDebuff', 'queueAction', 'startActionResolution',
  'queueEnemyActions', 'handleGameOver', 'endRound', 'performArt', 'applyItemEffect', 'startNextWave',
];

/** A stand-in for every DOM object: any property or call yields another stand-in. */
function fakeDom() {
  const store = new Map();
  const node = new Proxy(function () {}, {
    get(_t, key) {
      if (key === Symbol.toPrimitive) return () => 0;
      if (key === Symbol.iterator) return function* () {};
      if (key === 'forEach') return () => {};
      if (key === 'length') return 0;
      if (key === 'querySelector' || key === 'closest') return () => null;
      return store.has(key) ? store.get(key) : node;
    },
    set(_t, key, value) { store.set(key, value); return true; },
    apply: () => node,
  });
  return node;
}

export function loadLegacy(path) {
  const source = readFileSync(path, 'utf8');
  const anchor = 'initializeGame();\n\n}); // End DOMContentLoaded';
  const text = source.replaceAll('\r\n', '\n');
  if (!text.includes(anchor)) throw new Error('game.js no longer ends the way this loader expects');
  const patched = text.replace(anchor, `globalThis.__sd = { ${EXPORTS.join(', ')} };\n${anchor}`);

  let now = 0, seq = 0, timers = [];
  let random = () => 0.5;
  const math = Object.create(Math, { random: { value: () => random() } });
  for (const k of Object.getOwnPropertyNames(Math)) if (k !== 'random') Object.defineProperty(math, k, { value: Math[k] });
  const dom = fakeDom();
  let boot;
  const document = new Proxy({}, {
    get: (_t, k) => (k === 'addEventListener' ? (type, fn) => { if (type === 'DOMContentLoaded') boot = fn; } : dom[k]),
  });
  const sandbox = {
    document, window: dom, console: { log() {}, error: console.error }, Math: math,
    setTimeout: (fn, ms = 0) => { timers.push({ at: now + ms, id: ++seq, fn }); return seq; },
    clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); },
    requestAnimationFrame: (fn) => sandbox.setTimeout(fn, 16),
  };
  vm.createContext(sandbox);
  vm.runInContext(patched, sandbox, { filename: 'game.js' });
  boot();
  return {
    ...sandbox.__sd,
    sha256: createHash('sha256').update(source).digest('hex'),
    setRandom(fn) { random = fn; },
    /** Run queued animation timers until none are left or `limitMs` of virtual time passes. */
    runTimers(limitMs = 60_000) {
      const end = now + limitMs;
      for (;;) {
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        if (!timers.length || timers[0].at > end) break;
        const t = timers.shift(); now = t.at; t.fn();
      }
    },
  };
}

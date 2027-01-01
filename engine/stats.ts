import type { ClassDef, CombatRules, EliteRules, EnemyArchetype, LinearCurve } from '../data/schema';

export interface Combatant {
  level: number;
  maxHp: number;
  maxMp: number;
  str: number;
  def: number;
  int: number;
  mnd: number;
}

/** Total of a repeating per-level gain. `[1, 2]` is +1 on odd levels and +2 on even levels. */
function totalGain(cycle: readonly number[], level: number): number {
  let total = 0;
  for (let i = 0; i < level; i++) total += cycle[i % cycle.length] ?? 0;
  return total;
}

function maxMpAtLevel(mp: ClassDef['mp'], level: number): number {
  let value = mp.base;
  for (let l = 1; l <= level; l++) {
    if (l > 1) value = Math.round(value * mp.compoundRate);
    value = Math.min(value + mp.perLevel, mp.cap);
  }
  return value;
}

export function characterAtLevel(def: ClassDef, level: number): Combatant {
  const stat = (key: 'str' | 'def' | 'int' | 'mnd'): number => def.baseStats[key] + totalGain(def.statGain[key], level);
  return {
    level,
    maxHp: Math.round(def.hp.base + def.hp.perLevel * level),
    maxMp: maxMpAtLevel(def.mp, level),
    str: stat('str'), def: stat('def'), int: stat('int'), mnd: stat('mnd'),
  };
}

/** How large HP, damage and healing are at a wave. See `numberScale` in combat.json. */
export const numberScale = (rules: Pick<CombatRules, 'numberScale'>, wave: number): number => rules.numberScale.base + rules.numberScale.perWave * (wave - 1);

/** The same combatant with maximum HP at the size its wave uses. The curves above give it unscaled. */
export function sized<T extends Combatant>(c: T, scale: number): T {
  return { ...c, maxHp: Math.round(Number((c.maxHp * scale).toFixed(6))) };
}

/** Worlds count from 0. */
export function worldOfWave(wave: number, wavesPerWorld: number): number {
  return Math.floor((wave - 1) / wavesPerWorld);
}

function curveAt(curve: LinearCurve, wave: number, world: number, scale = 1): number {
  const exact = (curve.base + curve.perWave * (wave - 1) + curve.perWorld * world) * scale;
  // Drop floating-point noise first, so a value such as 31.5 always rounds the same way.
  return Math.round(Number(exact.toFixed(6)));
}

export function enemyAtWave(archetype: EnemyArchetype, wave: number, wavesPerWorld: number): Combatant {
  const world = worldOfWave(wave, wavesPerWorld);
  const at = (curve: LinearCurve): number => curveAt(curve, wave, world);
  const { curves } = archetype;
  return {
    level: wave,
    maxHp: curveAt(curves.hp, wave, world, archetype.hpByWorld[world]), maxMp: at(curves.mp),
    str: at(curves.str), def: at(curves.def), int: at(curves.int), mnd: at(curves.mnd),
  };
}

/** Raises the stats of an enemy built from its base archetype. Its level stays the wave number. */
export function asElite(base: Combatant, rules: EliteRules): Combatant {
  const elite = { ...base };
  for (const stat of rules.scales) elite[stat] = Math.round(Number((base[stat] * rules.statMultiplier).toFixed(6)));
  return elite;
}

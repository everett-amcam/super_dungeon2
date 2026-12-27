import type { CombatRules } from '../data/schema';

/**
 * The damage formulas, as pure functions of their inputs. `roll` is passed in: the caller
 * draws it from the seeded generator, and the tables pass the average.
 */
type Physical = { level: number; str: number; def: number };
type Magical = { level: number; int: number; mnd: number };

const settle = (raw: number, rules: CombatRules): number => Math.max(rules.minDamage, Math.round(raw));

export function physicalDamage(attacker: Pick<Physical, 'level' | 'str'>, target: Pick<Physical, 'level' | 'def'>, roll: number, rules: CombatRules): number {
  return settle((attacker.level + attacker.str) * roll - (target.level + target.def), rules);
}

export function magicDamage(caster: Pick<Magical, 'level' | 'int'>, target: Pick<Magical, 'level' | 'mnd'>, power: number, roll: number, rules: CombatRules): number {
  return settle((caster.level + caster.int) * power * roll - (target.level + target.mnd), rules);
}

export function spellbladeDamage(attacker: Physical & Magical, target: Physical & Magical, roll: number, rules: CombatRules): number {
  return settle((attacker.level + attacker.str + attacker.int) * roll - (target.level + (target.def + target.mnd) / 2), rules);
}

/** The bruiser ability: no roll, and the target's defence counts more than once. */
export function heavyHitDamage(attacker: Pick<Physical, 'level' | 'str'>, target: Pick<Physical, 'level' | 'def'>, rules: CombatRules): number {
  const { offenseMultiplier, defenseMultiplier } = rules.heavyHit;
  return settle((attacker.level + attacker.str) * offenseMultiplier - (target.level + target.def) * defenseMultiplier, rules);
}

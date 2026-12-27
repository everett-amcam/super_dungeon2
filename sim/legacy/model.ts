/** What the CURRENT game computes, read from data recorded by running its game.js. For comparison only. */
import legacy from './legacy-data.json' with { type: 'json' };
import type { Combatant } from '../../engine/stats';

export type LegacyClass = keyof typeof legacy.characters;
export type LegacyArchetype = keyof typeof legacy.enemies;

const LEGACY_ROLL = 1.725;
const settle = (raw: number): number => Math.max(1, Math.round(raw));

function toCombatant(row: number[] | undefined, level: number): Combatant {
  if (row?.length !== 6) throw new Error(`No legacy data for level ${level}`);
  const [maxHp, maxMp, str, def, int, mnd] = row as [number, number, number, number, number, number];
  return { level, maxHp, maxMp, str, def, int, mnd };
}

export const legacyHero = (name: LegacyClass, level: number): Combatant => toCombatant(legacy.characters[name][level - 1], level);
export const legacyFoe = (archetype: LegacyArchetype, wave: number): Combatant => toCombatant(legacy.enemies[archetype][wave - 1], wave);

export const legacyAttack = (a: Combatant, t: Combatant, roll = LEGACY_ROLL): number => settle((a.level + a.str) * roll - (t.level + t.def));
export const legacySpell = (a: Combatant, t: Combatant, tier: number, roll = LEGACY_ROLL): number => settle((a.level + a.int) * tier * roll - (t.level + t.mnd));
export const legacyOrison = (a: Combatant, t: Combatant, roll = LEGACY_ROLL): number => settle((a.level + a.int) * 1.25 * roll - (t.level + t.mnd));
export const legacyBruiserAbility = (a: Combatant, t: Combatant, roll = LEGACY_ROLL): number => legacyAttack(a, t, roll) + Math.round(a.maxHp * 0.2);
/** Rage replaces the roll with a flat 3. */
export const legacyRage = (a: Combatant, t: Combatant): number => legacyAttack(a, t, 3);
/** Highest elemental tier the Sorceress knows at a level (Omni counts as 5). */
export const legacySorceressTier = (level: number): number => (level >= 65 ? 5 : level >= 40 ? 3 : level >= 10 ? 2 : 1);
export const legacySamples = legacy.samples;
export const legacyUnlocks = { schedule: legacy.unlockSchedule as Record<string, Record<string, string[]>>, initial: legacy.initialPowers as Record<string, string[]> };

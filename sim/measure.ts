import { byId, content } from '../data/index';
import type { ArchetypeId } from '../data/schema';
import { heavyHitDamage, magicDamage, physicalDamage } from '../engine/damage';
import { asElite, characterAtLevel, enemyAtWave, type Combatant } from '../engine/stats';

export type AttackKind = 'basic' | 'heavy-hit' | 'orison';

const { combat, waves } = content;
export const averageRoll = (combat.roll.min + combat.roll.max) / 2;
export const lastWave = waves.worlds.length * waves.wavesPerWorld;

/** Characters enter wave n at level n: everyone starts at 1 and gains one level per wave survived. */
export const hero = (classId: string, wave: number): Combatant => characterAtLevel(byId(content.classes, classId), wave);
export const foe = (archetype: ArchetypeId, wave: number): Combatant => enemyAtWave(byId(content.archetypes, archetype), wave, waves.wavesPerWorld);
export const eliteFoe = (base: ArchetypeId, wave: number): Combatant => asElite(foe(base, wave), content.elite);

export const plainHit = (attacker: Combatant, target: Combatant, roll = averageRoll): number => physicalDamage(attacker, target, roll, combat);

export function enemyHit(attack: AttackKind, attacker: Combatant, target: Combatant, roll = averageRoll): number {
  switch (attack) {
    case 'basic': return physicalDamage(attacker, target, roll, combat);
    case 'heavy-hit': return heavyHitDamage(attacker, target, combat);
    case 'orison': return magicDamage(attacker, target, combat.orisonPower, roll, combat);
  }
}

/** Damage per target of the strongest elemental spell the class knows, or undefined if it knows none. */
export function bestSpell(classId: string, wave: number, target: Combatant): { name: string; damage: number } | undefined {
  const known = byId(content.classes, classId).abilities.filter((a) => a.level <= wave).map((a) => byId(content.abilities, a.id));
  const spells = known.filter((a) => a.kind === 'spell' && a.element !== undefined);
  const best = spells.sort((a, b) => (b.tier ?? 0) - (a.tier ?? 0))[0];
  if (!best) return undefined;
  const power = combat.spellTierPower[String(best.tier)];
  if (power === undefined) throw new Error(`combat.json has no spellTierPower for tier ${best.tier}`);
  const scale = best.effects.reduce((most, e) => (e.do === 'damage' ? Math.max(most, e.multiplier) : most), 0);
  return { name: best.name, damage: Math.round(magicDamage(hero(classId, wave), target, power, averageRoll, combat) * scale) };
}

/** The letters each archetype uses in the wave compositions. E and K are Elites built from a bruiser and a caster. Bosses have the last wave to themselves. */
const compositionLetter: Record<Exclude<ArchetypeId, 'boss'>, string> = { weakling: 'W', bruiser: 'BE', caster: 'CK', support: 'S' };

/**
 * The waves of a world (counted from 0) where an archetype appears, as itself or as an Elite.
 */
export function wavesFor(archetype: ArchetypeId, world: number): number[] {
  const first = world * waves.wavesPerWorld + 1;
  if (archetype === 'boss') return [first + waves.wavesPerWorld - 1];
  const all = waves.compositions.map((composition, i) => ({ composition, wave: first + i }));
  const placed = all.filter((w) => [...compositionLetter[archetype]].some((letter) => w.composition.includes(letter)));
  return placed.map((w) => w.wave);
}

/** The waves with an Elite of this base. */
export function eliteWavesFor(base: ArchetypeId, world: number): number[] {
  const letter = base === 'bruiser' ? 'E' : 'K';
  return waves.compositions.flatMap((composition, i) => (composition.includes(letter) ? [world * waves.wavesPerWorld + 1 + i] : []));
}

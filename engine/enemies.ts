import { find, type Content } from './content';
import type { Rng } from './rng';
import { asElite, enemyAtWave, numberScale, sized, worldOfWave } from './stats';
import type { BattleState, Enemy } from './types';

/** `enemy` is an id in enemies.json. */
export interface Spawn { enemy: string; elite?: boolean }

const LETTERS: Record<string, { archetype: string; elite?: boolean }> = {
  W: { archetype: 'weakling' }, B: { archetype: 'bruiser' }, C: { archetype: 'caster' }, S: { archetype: 'support' }, E: { archetype: 'bruiser', elite: true }, K: { archetype: 'caster', elite: true },
};

/** The enemies that the wave table puts in a wave. */
export function spawnsForWave(content: Content, wave: number): Spawn[] {
  const { worlds, wavesPerWorld, compositions } = content.waves;
  const world = worlds[worldOfWave(wave, wavesPerWorld)];
  if (!world || wave < 1) throw new Error(`There is no wave ${wave}`);
  const composition = compositions[(wave - 1) % wavesPerWorld];
  // The composition list leaves out the last wave of a world, which is its boss.
  const slots = composition === undefined ? [{ archetype: 'boss' }] : [...composition].map((letter) => LETTERS[letter]);
  return slots.map((slot) => {
    const enemy = content.enemies.find((e) => e.world === world.id && e.archetype === slot?.archetype);
    if (!enemy) throw new Error(`${world.name} has no ${slot?.archetype}`);
    return { enemy: enemy.id, ...(slot?.elite && { elite: true }) };
  });
}

export function createEnemies(content: Content, wave: number, spawns: readonly Spawn[]): Enemy[] {
  return spawns.map(({ enemy, elite = false }, i) => {
    const { archetype } = find(content.enemies, enemy);
    if (elite && !content.elite.baseArchetypes.includes(archetype)) throw new Error(`A ${archetype} cannot be an Elite`);
    const base = enemyAtWave(find(content.archetypes, archetype), wave, content.waves.wavesPerWorld);
    const stats = sized(elite ? asElite(base, content.elite) : base, numberScale(content.combat, wave));
    return { id: `enemy-${i + 1}`, side: 'enemy', enemyId: enemy, elite, ...stats, hp: stats.maxHp, mp: stats.maxMp, statuses: [] };
  });
}

export type EnemyAction = 'attack' | 'heavy-hit' | 'orison' | 'breath' | 'support';
export interface EnemyPlan { action: EnemyAction; target: string }

/** What an enemy will do this round, and to whom. Decided before anything resolves. */
export function planEnemy(content: Content, state: BattleState, enemy: Enemy, rng: Rng): EnemyPlan[] {
  const def = find(content.enemies, enemy.enemyId);
  const living = state.party.filter((p) => p.hp > 0);
  const pickTarget = (): string => rng.pick(living).id;
  const attack = (target: string): EnemyPlan => ({ action: 'attack', target });

  if (def.supportType !== undefined) {
    const { cast } = find(content.support.types, def.supportType);
    const cost = cast.kind === 'heal' ? cast.mpCost : find(content.actions, cast.ability).mpCost;
    const target = pickTarget();
    return [rng.chance(content.support.castChance) && enemy.mp >= cost ? { action: 'support', target } : attack(target)];
  }

  const world = content.waves.worlds[worldOfWave(state.wave, content.waves.wavesPerWorld)];
  const isBoss = def.archetype === 'boss';
  const actions = isBoss ? world?.bossActions ?? 1 : enemy.elite ? content.elite.actions : 1;
  // A boss uses its breath at most once a round, and combat.json says whether it aims every attack at one character. Each action of an Elite is chosen afresh.
  let usesLeft = enemy.elite ? content.elite.maxAbilityUses[def.archetype] ?? 0 : 1;
  let mp = enemy.mp;
  const shared = isBoss && content.combat.bossAttacksShareTarget ? pickTarget() : undefined;
  return Array.from({ length: actions }, () => {
    const target = shared ?? pickTarget();
    const cost = def.ability?.kind === 'orison' ? content.combat.orison.mpCost : 0;
    if (!def.ability || usesLeft < 1 || mp < cost || !rng.chance(def.ability.chance)) return attack(target);
    usesLeft--;
    mp -= cost;
    return { action: def.ability.kind, target };
  });
}

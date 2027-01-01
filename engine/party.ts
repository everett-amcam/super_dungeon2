import type { Recovery } from '../data/schema';
import { find, roundClean, type Content } from './content';
import { noBonuses, type Bonuses } from './gear';
import { characterAtLevel, numberScale, sized, type Combatant } from './stats';
import type { BattleEvent, Kit, PartyMember } from './types';

/**
 * A class at a level, with what its gear adds. Maximum HP never falls below 1, and is at the size `wave` uses (numberScale in
 * combat.json). Someone who missed level-ups while KO'd is below the wave, so callers in a run pass the wave.
 */
export function statsWith(content: Content, classId: string, level: number, bonuses: Bonuses = noBonuses(), wave = level): Combatant {
  const c = characterAtLevel(find(content.classes, classId), level);
  return sized({
    level, maxHp: Math.max(1, c.maxHp + bonuses.maxHp), maxMp: Math.max(0, c.maxMp + bonuses.maxMp),
    str: c.str + bonuses.str, def: c.def + bonuses.def, int: c.int + bonuses.int, mnd: c.mnd + bonuses.mnd,
  }, numberScale(content.combat, wave));
}

/** The same character with this kit, or with none. */
const withKit = ({ kit: _, ...member }: PartyMember, kit: Kit | undefined): PartyMember => (kit ? { ...member, kit } : member);

/** Recomputes a character's stats after a change of gear. It never heals: current HP and MP are only capped by the new maximum. */
export function refit(content: Content, member: PartyMember, bonuses: Bonuses, wave: number, kit?: Kit): PartyMember {
  const stats = statsWith(content, member.classId, member.level, bonuses, wave);
  return withKit({ ...member, ...stats, hp: Math.min(member.hp, stats.maxHp), mp: Math.min(member.mp, stats.maxMp) }, kit);
}

/** The same character in another class at the same level, fully restored, as the Tavern leaves them. */
export function changeClass(content: Content, member: PartyMember, classId: string, bonuses: Bonuses, wave: number, kit?: Kit): PartyMember {
  const stats = statsWith(content, classId, member.level, bonuses, wave);
  return withKit({ ...member, classId, ...stats, hp: stats.maxHp, mp: stats.maxMp, statuses: [], gauge: 0, stance: null, aura: null, challenge: null, form: null }, kit);
}

export const CHARACTERS = ['red', 'blue', 'green', 'yellow'] as const;

/** One class for each of Red, Blue, Green and Yellow, in that order. */
export function createParty(content: Content, classIds: readonly string[], level = 1, wave = level): PartyMember[] {
  if (classIds.length !== CHARACTERS.length) throw new Error(`A party needs ${CHARACTERS.length} classes`);
  return CHARACTERS.map((id, i) => {
    const classId = classIds[i] as string;
    const stats = statsWith(content, classId, level, noBonuses(), wave);
    return { id, side: 'party', classId, ...stats, hp: stats.maxHp, mp: stats.maxMp, statuses: [], gauge: 0, stance: null, aura: null, challenge: null, form: null };
  });
}

/**
 * Every living character gains a level. Maximum HP and MP rise, and current HP and MP rise by the share of that gain set in run.json.
 * HP then moves to the size `nextWave` uses, for the KO'd too. Wounds grow with it, so a character keeps the same share missing.
 * `bonusesOf` gives what each character's gear adds, so it is kept through the level-up.
 */
export function levelUpParty(content: Content, party: readonly PartyMember[], nextWave: number, bonusesOf: (id: string) => Bonuses = noBonuses): { party: PartyMember[]; events: BattleEvent[] } {
  const events: BattleEvent[] = [];
  const growth = numberScale(content.combat, nextWave) / numberScale(content.combat, nextWave - 1);
  const next = party.map((member) => {
    if (member.hp <= 0) return { ...member, ...statsWith(content, member.classId, member.level, bonusesOf(member.id), nextWave) };
    const stats = statsWith(content, member.classId, member.level + 1, bonusesOf(member.id), nextWave);
    events.push({ type: 'level-up', target: member.id, level: stats.level, maxHp: stats.maxHp, maxMp: stats.maxMp });
    const { hpGainRestored, mpGainRestored } = content.run.levelUp;
    const hp = Math.min(stats.maxHp, Math.max(1, roundClean(member.hp * growth + (stats.maxHp - member.maxHp * growth) * hpGainRestored)));
    const mp = Math.min(stats.maxMp, member.mp + roundClean((stats.maxMp - member.maxMp) * mpGainRestored));
    return { ...member, ...stats, hp, mp };
  });
  return { party: next, events };
}

/** The Tavern's reset: everyone revived and full, with no statuses, gauge, Aura or form. */
export function restoreParty(party: readonly PartyMember[]): PartyMember[] {
  return party.map((m) => ({ ...m, hp: m.maxHp, mp: m.maxMp, statuses: [], gauge: 0, stance: null, aura: null, challenge: null, form: null }));
}

/**
 * A consumable or a Tent, used between waves. Shares are of each character's own maximum.
 * A revived character comes back with nothing but HP: no statuses, gauge, Aura or form.
 */
export function recoverParty(party: readonly PartyMember[], restores: Recovery): PartyMember[] {
  const { hpShare = 0, mpShare = 0, reviveHpShare = 0 } = restores;
  return party.map((m) => {
    const revived = m.hp <= 0 && reviveHpShare > 0;
    if (m.hp <= 0 && !revived) return m;
    const hp = revived ? Math.max(1, roundClean(m.maxHp * reviveHpShare)) : Math.min(m.maxHp, m.hp + roundClean(m.maxHp * hpShare));
    const mp = Math.min(m.maxMp, m.mp + roundClean(m.maxMp * mpShare));
    return revived ? { ...m, hp, mp, statuses: [], gauge: 0, stance: null, aura: null, challenge: null, form: null } : { ...m, hp, mp };
  });
}

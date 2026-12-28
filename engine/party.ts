import type { Recovery } from '../data/schema';
import { find, roundClean, type Content } from './content';
import { characterAtLevel } from './stats';
import type { BattleEvent, PartyMember } from './types';

export const CHARACTERS = ['red', 'blue', 'green', 'yellow'] as const;

/** One class for each of Red, Blue, Green and Yellow, in that order. */
export function createParty(content: Content, classIds: readonly string[], level = 1): PartyMember[] {
  if (classIds.length !== CHARACTERS.length) throw new Error(`A party needs ${CHARACTERS.length} classes`);
  return CHARACTERS.map((id, i) => {
    const classId = classIds[i] as string;
    const stats = characterAtLevel(find(content.classes, classId), level);
    return { id, side: 'party', classId, ...stats, hp: stats.maxHp, mp: stats.maxMp, statuses: [], gauge: 0, stance: null, aura: null, challenge: null, form: null };
  });
}

/** Every living character gains a level. Maximum HP and MP rise, and current HP and MP rise by the share of that gain set in run.json. */
export function levelUpParty(content: Content, party: readonly PartyMember[]): { party: PartyMember[]; events: BattleEvent[] } {
  const events: BattleEvent[] = [];
  const next = party.map((member) => {
    if (member.hp <= 0) return member;
    const stats = characterAtLevel(find(content.classes, member.classId), member.level + 1);
    events.push({ type: 'level-up', target: member.id, level: stats.level, maxHp: stats.maxHp, maxMp: stats.maxMp });
    const { hpGainRestored, mpGainRestored } = content.run.levelUp;
    const hp = Math.min(stats.maxHp, member.hp + roundClean((stats.maxHp - member.maxHp) * hpGainRestored));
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

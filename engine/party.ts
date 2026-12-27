import { find, type Content } from './content';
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

/** Every living character gains a level. Maximum HP and MP rise. Current HP and MP do not. */
export function levelUpParty(content: Content, party: readonly PartyMember[]): { party: PartyMember[]; events: BattleEvent[] } {
  const events: BattleEvent[] = [];
  const next = party.map((member) => {
    if (member.hp <= 0) return member;
    const stats = characterAtLevel(find(content.classes, member.classId), member.level + 1);
    events.push({ type: 'level-up', target: member.id, level: stats.level, maxHp: stats.maxHp, maxMp: stats.maxMp });
    return { ...member, ...stats };
  });
  return { party: next, events };
}

/** The Tavern's reset: everyone revived and full, with no statuses, gauge, Aura or form. */
export function restoreParty(party: readonly PartyMember[]): PartyMember[] {
  return party.map((m) => ({ ...m, hp: m.maxHp, mp: m.maxMp, statuses: [], gauge: 0, stance: null, aura: null, challenge: null, form: null }));
}

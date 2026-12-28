import type { Content } from '../engine/content';
import { recoverParty } from '../engine/party';
import type { PartyMember } from '../engine/types';

/** What the scripted player does between two waves: which of the offered consumables to take, and whether to pitch the Tent. */
export interface CampChoice { consumable?: string; tent: boolean }
export type CampPolicy = (content: Content, party: readonly PartyMember[], camp: { offered: readonly string[]; tents: number; bossNext: boolean }) => CampChoice;

const mean = (list: number[]): number => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 1);
/** Average HP share over the whole party, the KO'd counting as 0, and average MP share over the living who have MP. */
export const hpShareOf = (party: readonly PartyMember[]): number => mean(party.map((p) => Math.max(0, p.hp) / p.maxHp));
export const mpShareOf = (party: readonly PartyMember[]): number => mean(party.filter((p) => p.hp > 0 && p.maxMp > 0).map((p) => p.mp / p.maxMp));

/**
 * A sensible player. Takes whichever consumable restores the most, counting a revived character
 * double and MP at half the worth of HP. Pitches the Tent when the party is badly hurt, when
 * someone is still down and the Tent revives, or before a boss, since the Tavern after it hands out the next one.
 */
export const steadyCamp: CampPolicy = (content, party, { offered, tents, bossNext }) => {
  const worth = (after: readonly PartyMember[]): number =>
    hpShareOf(after) - hpShareOf(party) + 0.5 * (mpShareOf(after) - mpShareOf(party)) + 0.25 * (party.filter((p) => p.hp <= 0).length - after.filter((p) => p.hp <= 0).length);
  let best: { id: string; value: number; after: PartyMember[] } | undefined;
  for (const c of content.run.consumables.filter((c) => offered.includes(c.id))) {
    const after = recoverParty(party, c.restores), value = worth(after);
    if (!best || value > best.value) best = { id: c.id, value, after };
  }
  const now = best?.after ?? party;
  const hp = hpShareOf(now), mp = mpShareOf(now);
  const revives = (content.run.tent.restores.reviveHpShare ?? 0) > 0;
  const tent = tents > 0 && (hp < 0.5 || (revives && now.some((p) => p.hp <= 0)) || (bossNext && (hp < 0.9 || mp < 0.7)));
  return { ...(best && { consumable: best.id }), tent };
};

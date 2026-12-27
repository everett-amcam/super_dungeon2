/** Equipment sums, for measuring what draft items do to the tables. Not the run layer. */
import { content } from '../data/index';
import type { Item, Proficiency } from '../data/schema';
import type { Combatant } from '../engine/stats';

export type BonusKey = keyof Item['bonuses'];

export function canEquip(item: Item, p: Proficiency): boolean {
  switch (item.slot) {
    case 'mainHand': return p.weapons.includes(item.category) && (!item.twoHanded || p.twoHanded);
    case 'offHand': return p.offHand.includes(item.category);
    case 'armor': return p.armor.includes(item.category);
    case 'head': return p.head.includes(item.category);
  }
}

export function pointsOf(item: Item): number {
  const { hpPerPoint, mpPerPoint } = content.itemBudget;
  const b = item.bonuses;
  return (b.str ?? 0) + (b.def ?? 0) + (b.int ?? 0) + (b.mnd ?? 0) + (b.maxHp ?? 0) / hpPerPoint + (b.maxMp ?? 0) / mpPerPoint;
}

export function budgetOf(item: Item): number {
  const { base, perWave, slotShare, passiveCost } = content.itemBudget;
  const share = item.slot === 'mainHand' ? slotShare[item.twoHanded ? 'twoHanded' : 'mainHand'] : item.slot === 'head' ? slotShare.head : slotShare[item.category];
  return (base + (perWave * (item.band[0] + item.band[1])) / 2) * share * (item.passive ? 1 - passiveCost : 1);
}

export interface Loadout { items: Item[]; bonuses: Record<BonusKey, number> }

/** The on-band set that adds most of the wanted stats: one item in each slot the class can fill. */
export function bestLoadout(classId: string, wave: number, want: Partial<Record<BonusKey, number>>): Loadout {
  const p = content.proficiency.classes.find((c) => c.class === classId);
  if (!p) throw new Error(`No proficiency entry for "${classId}"`);
  const share = content.proficiency.offHandWeaponStatShare;
  const inBand = content.items.filter((i) => i.band[0] <= wave && wave <= i.band[1] && canEquip(i, p));
  const worth = (i: Item, scale = 1): number => Object.entries(i.bonuses).reduce((s, [k, v]) => s + Math.floor((v ?? 0) * scale) * (want[k as BonusKey] ?? 0), 0);
  const best = (list: Item[], scale = 1): Item[] => list.sort((a, b) => worth(b, scale) - worth(a, scale) || a.id.localeCompare(b.id)).slice(0, 1);

  const main = inBand.filter((i) => i.slot === 'mainHand');
  const two = best(main.filter((i) => i.slot === 'mainHand' && i.twoHanded));
  const one = best(main.filter((i) => i.slot === 'mainHand' && !i.twoHanded));
  const second = p.dualWield ? best(main.filter((i) => i.slot === 'mainHand' && !i.twoHanded && i !== one[0]), share) : best(inBand.filter((i) => i.slot === 'offHand'));
  const secondScale = p.dualWield ? share : 1;
  const sum = (list: Item[], scale = 1): number => list.reduce((s, i) => s + worth(i, scale), 0);
  const twoHanded = sum(two) > sum(one) + sum(second, secondScale);

  const equipped: [Item[], number][] = [
    [twoHanded ? two : one, 1], [twoHanded ? [] : second, secondScale],
    [best(inBand.filter((i) => i.slot === 'armor')), 1], [best(inBand.filter((i) => i.slot === 'head')), 1],
  ];
  const bonuses: Record<BonusKey, number> = { str: 0, def: 0, int: 0, mnd: 0, maxHp: 0, maxMp: 0 };
  for (const [list, scale] of equipped) for (const i of list) for (const [k, v] of Object.entries(i.bonuses)) bonuses[k as BonusKey] += Math.floor((v ?? 0) * scale);
  return { items: equipped.flatMap(([list]) => list), bonuses };
}

export function equip(c: Combatant, { bonuses: b }: Loadout): Combatant {
  return { ...c, maxHp: c.maxHp + b.maxHp, maxMp: c.maxMp + b.maxMp, str: c.str + b.str, def: c.def + b.def, int: c.int + b.int, mnd: c.mnd + b.mnd };
}

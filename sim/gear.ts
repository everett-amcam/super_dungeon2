/** Equipment sums, for measuring what draft items do to the tables. Not the run layer. */
import { content } from '../data/index';
import type { Item, Rarity } from '../data/schema';
import { canEquip } from '../engine/gear';
import { greenId, itemOf, slotShare } from '../engine/items';
import type { Combatant } from '../engine/stats';

export { canEquip };

export type BonusKey = keyof Item['bonuses'];

export function pointsOf(item: Item): number {
  const { hpPerPoint, mpPerPoint } = content.itemBudget;
  const b = item.bonuses;
  return (b.str ?? 0) + (b.def ?? 0) + (b.int ?? 0) + (b.mnd ?? 0) + (b.maxHp ?? 0) / hpPerPoint + (b.maxMp ?? 0) / mpPerPoint;
}

export function budgetOf(item: Item): number {
  const { base, perWave, rarityShare } = content.itemBudget;
  if (item.rarity === 'green') throw new Error('A green item has no budget of its own');
  return (base + (perWave * (item.band[0] + item.band[1])) / 2) * slotShare(content, item) * rarityShare[item.rarity];
}

export interface Loadout { items: Item[]; bonuses: Record<BonusKey, number> }

/** Every item of these tiers that can drop at this wave, green ones with each aspect. */
export function itemsAt(wave: number, rarities: readonly Rarity[]): Item[] {
  const inBand = content.items.filter((i) => !i.starter && i.band[0] <= wave && wave <= i.band[1]);
  return [
    ...inBand.filter((i) => rarities.includes(i.rarity)),
    ...(rarities.includes('green') ? inBand.filter((i) => i.rarity === 'white').flatMap((i) => content.aspects.map((a) => itemOf(content, greenId(i.id, a.id, wave)))) : []),
  ];
}

/** The on-band set of these tiers that adds most of the wanted stats: one item in each slot the class can fill. */
export function bestLoadout(classId: string, wave: number, want: Partial<Record<BonusKey, number>>, rarities: readonly Rarity[] = ['white']): Loadout {
  const p = content.proficiency.classes.find((c) => c.class === classId);
  if (!p) throw new Error(`No proficiency entry for "${classId}"`);
  const share = content.proficiency.offHandWeaponStatShare;
  const inBand = itemsAt(wave, rarities).filter((i) => canEquip(i, p));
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

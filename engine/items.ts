import type { Item, Passive } from '../data/schema';
import { find, roundClean, type Content } from './content';

/**
 * Items by id. White, blue, purple and orange items are in the data file under their own id. A green
 * item is a white one with an aspect, and its id says so: `shortsword+bears@18` is a Shortsword of
 * Bears that dropped at wave 18. So an id alone is enough to save, and the numbers stay in the data.
 */
const GREEN = /^([a-z-]+)\+([a-z]+)@([1-9]\d{0,2})$/;

export const greenId = (base: string, aspect: string, wave: number): string => `${base}+${aspect}@${wave}`;

/** What a slot's items are worth against a one-handed weapon's. */
export function slotShare(content: Content, item: Item): number {
  const shares = content.itemBudget.slotShare;
  return item.slot === 'mainHand' ? shares[item.twoHanded ? 'twoHanded' : 'mainHand'] : item.slot === 'head' ? shares.head : shares[item.category];
}

function enhance(content: Content, base: Item, aspectId: string, wave: number): Item {
  const { greens, itemBudget } = content, aspect = find(content.aspects, aspectId);
  const points = ((greens.base + greens.perWave * wave) * slotShare(content, base)) / aspect.stats.length;
  const bonuses = { ...base.bonuses };
  for (const stat of aspect.stats) {
    // A stat rounds up, so an aspect always shows, even on a small early item.
    const more = stat === 'maxHp' ? roundClean(points * itemBudget.hpPerPoint) : stat === 'maxMp' ? roundClean(points * itemBudget.mpPerPoint) : Math.ceil(Number(points.toFixed(6)));
    bonuses[stat] = (bonuses[stat] ?? 0) + Math.max(1, more);
  }
  return { ...base, id: greenId(base.id, aspectId, wave), name: `${base.name} ${aspect.name}`, rarity: 'green', bonuses };
}

/** The item with this id, or undefined if there is no such item. */
export function findItem(content: Content, id: string): Item | undefined {
  const green = GREEN.exec(id);
  if (!green) return content.items.find((i) => i.id === id);
  const [, baseId, aspectId, at] = green, wave = Number(at), base = content.items.find((i) => i.id === baseId);
  if (!base || base.rarity !== 'white' || base.starter || wave < base.band[0] || wave > base.band[1] || !content.aspects.some((a) => a.id === aspectId)) return undefined;
  return enhance(content, base, aspectId!, wave);
}

export function itemOf(content: Content, id: string): Item {
  const item = findItem(content, id);
  if (!item) throw new Error(`No item with id "${id}"`);
  return item;
}

/** All of one kind of passive that is worn, added up. Zero when there is none. */
export const passiveSum = (passives: readonly Passive[] | undefined, kind: Passive['kind'], element?: string): number =>
  (passives ?? []).reduce((sum, p) => (p.kind === kind && p.element === element ? sum + p.amount : sum), 0);

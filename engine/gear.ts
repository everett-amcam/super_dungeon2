import type { GearSkill, Item, Proficiency } from '../data/schema';
import { find, type Content } from './content';
import { itemOf } from './items';
import type { Kit } from './types';

export const SLOTS = ['mainHand', 'offHand', 'armor', 'head'] as const;
export type Slot = (typeof SLOTS)[number];
/** An item id in each slot, or null. A two-handed weapon sits in mainHand and keeps offHand empty. */
export type Equipment = Record<Slot, string | null>;
export type Bonuses = Record<'str' | 'def' | 'int' | 'mnd' | 'maxHp' | 'maxMp', number>;

export const emptyEquipment = (): Equipment => ({ mainHand: null, offHand: null, armor: null, head: null });
export const noBonuses = (): Bonuses => ({ str: 0, def: 0, int: 0, mnd: 0, maxHp: 0, maxMp: 0 });
export const wornItems = (equipment: Equipment): string[] => SLOTS.flatMap((slot) => equipment[slot] ?? []);

export function proficiencyOf(content: Content, classId: string): Proficiency {
  const found = content.proficiency.classes.find((p) => p.class === classId);
  if (!found) throw new Error(`No proficiency entry for "${classId}"`);
  return found;
}

/** Whether the class may use the item in the item's own slot. */
export function canEquip(item: Item, p: Proficiency): boolean {
  switch (item.slot) {
    case 'mainHand': return p.weapons.includes(item.category) && (!item.twoHanded || p.twoHanded);
    case 'offHand': return p.offHand.includes(item.category);
    case 'armor': return p.armor.includes(item.category);
    case 'head': return p.head.includes(item.category);
  }
}

/** As canEquip, and a dual wielder may also carry a one-handed weapon in the off hand. */
export function fitsSlot(item: Item, slot: Slot, p: Proficiency): boolean {
  if (slot === 'offHand' && item.slot === 'mainHand') return p.dualWield && !item.twoHanded && canEquip(item, p);
  return item.slot === slot && canEquip(item, p);
}

/** The slots the class could put the item in, the item's own slot first. */
export const slotsFor = (item: Item, p: Proficiency): Slot[] =>
  [item.slot, ...SLOTS.filter((s) => s !== item.slot)].filter((slot) => fitsSlot(item, slot, p));

/** What the worn items add to this class. A weapon in the off hand counts for a share of its stats, rounded down. */
export function gearBonuses(content: Content, equipment: Equipment, classId: string): Bonuses {
  const total = noBonuses(), times = find(content.classes, classId).gear?.bonusMultiplier ?? 1;
  for (const slot of SLOTS) {
    const id = equipment[slot];
    if (id === null) continue;
    const item = itemOf(content, id);
    const scale = slot === 'offHand' && item.slot === 'mainHand' ? content.proficiency.offHandWeaponStatShare : 1;
    for (const key of Object.keys(total) as (keyof Bonuses)[]) total[key] += Math.floor((item.bonuses[key] ?? 0) * scale) * times;
  }
  return total;
}

/** The Skills this gear would grant, in the order of the data file, each once. */
export function skillsFrom(content: Content, equipment: Equipment): string[] {
  const fits = (want: GearSkill['worn'][number]): boolean => {
    const id = equipment[want.slot];
    if (id === null) return false;
    const item = itemOf(content, id), weapon = item.slot === 'mainHand' ? item : undefined;
    return (want.category === undefined || item.category === want.category) && (want.family === undefined || weapon?.family === want.family)
      && (want.twoHanded === undefined || weapon?.twoHanded === want.twoHanded);
  };
  return [...new Set(content.gearSkills.filter((g) => g.worn.every(fits)).map((g) => g.skill))];
}

/** What battle needs to know about the gear besides stats, or undefined when that is nothing. A passive counts in full in either hand. */
export function kitOf(content: Content, equipment: Equipment, classId: string): Kit | undefined {
  const rule = find(content.classes, classId).gear;
  const passives = wornItems(equipment).flatMap((id) => itemOf(content, id).passives ?? []), extra = passives.length ? { passives } : {};
  if (!rule?.grantsSkills) return passives.length ? { skills: [], weaponStr: 0, ...extra } : undefined;
  const weapon = equipment.mainHand === null ? undefined : itemOf(content, equipment.mainHand);
  return { skills: skillsFrom(content, equipment), weaponStr: (weapon?.bonuses.str ?? 0) * rule.bonusMultiplier, ...extra };
}

/**
 * Puts an item in a slot and returns what came off to make room: whatever was in the slot, and the
 * other hand's item when a two-handed weapon is involved. Changes `equipment`.
 */
export function wear(content: Content, equipment: Equipment, classId: string, itemId: string, slot: Slot): string[] {
  const item = itemOf(content, itemId);
  if (!fitsSlot(item, slot, proficiencyOf(content, classId))) throw new Error(`A ${find(content.classes, classId).name} cannot put ${item.name} in ${slot}`);
  const off: string[] = [];
  const clear = (s: Slot): void => { const id = equipment[s]; if (id !== null) { off.push(id); equipment[s] = null; } };
  clear(slot);
  if (slot === 'mainHand' && item.slot === 'mainHand' && item.twoHanded) clear('offHand');
  const main = equipment.mainHand === null ? undefined : itemOf(content, equipment.mainHand);
  if (slot === 'offHand' && main?.slot === 'mainHand' && main.twoHanded) clear('mainHand');
  equipment[slot] = itemId;
  return off;
}

export const isStarter = (content: Content, itemId: string): boolean => itemOf(content, itemId).starter === true;

/** The starter items that would fill this character's empty main hand and armor slots. A two-handed one never pushes out what the off hand holds. */
export function startersFor(content: Content, equipment: Equipment, classId: string): { slot: Slot; item: string }[] {
  const { mainHand, armor } = find(content.classes, classId).starting, out: { slot: Slot; item: string }[] = [];
  const weapon = mainHand.find((id) => { const item = itemOf(content, id); return equipment.offHand === null || (item.slot === 'mainHand' && !item.twoHanded); });
  if (equipment.mainHand === null && weapon !== undefined) out.push({ slot: 'mainHand', item: weapon });
  if (equipment.armor === null) out.push({ slot: 'armor', item: armor });
  return out;
}

/** Takes off everything the class cannot use where it is, and returns it. Changes `equipment`. */
export function shed(content: Content, equipment: Equipment, classId: string): string[] {
  const p = proficiencyOf(content, classId), off: string[] = [];
  for (const slot of SLOTS) {
    const id = equipment[slot];
    if (id !== null && !fitsSlot(itemOf(content, id), slot, p)) { off.push(id); equipment[slot] = null; }
  }
  return off;
}

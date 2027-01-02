import { describe, expect, it } from 'vitest';
import { content } from '../../data/index';
import { find } from '../../engine/content';
import { fitsSlot, gearBonuses, emptyEquipment, proficiencyOf, slotsFor } from '../../engine/gear';
import { createParty } from '../../engine/party';
import { act, itemsInBand, stashOpen } from '../../engine/run';
import { decodeSave, encodeSave } from '../../save/format';
import { begin, clearTo, easy, hero, ofType, runOf, steps } from './helpers';

const item = (id: string) => find(content.items, id);

describe('who can wear what', () => {
  it('follows the proficiency table, with a second weapon only for dual wielders', () => {
    const [barbarian, paladin, sorceress, ninja] = ['barbarian', 'paladin', 'sorceress', 'ninja'].map((c) => proficiencyOf(content, c));
    expect(slotsFor(item('shortsword'), barbarian!)).toEqual(['mainHand', 'offHand']);
    expect(slotsFor(item('shortsword'), paladin!)).toEqual(['mainHand']);
    expect(slotsFor(item('shortsword'), sorceress!)).toEqual([]);
    expect(slotsFor(item('woodaxe'), barbarian!)).toEqual(['mainHand']);
    expect(slotsFor(item('woodaxe'), ninja!)).toEqual([]);
    expect(fitsSlot(item('buckler'), 'offHand', paladin!)).toBe(true);
    expect(fitsSlot(item('buckler'), 'offHand', barbarian!)).toBe(false);
    expect(fitsSlot(item('chainmail'), 'head', paladin!)).toBe(false);
  });

  it('counts a weapon in the off hand for its share, rounded down', () => {
    const share = content.proficiency.offHandWeaponStatShare, sword = item('shortsword').bonuses.str!;
    expect(gearBonuses(content, { ...emptyEquipment(), mainHand: 'shortsword', offHand: 'shortsword' }, 'barbarian').str).toBe(sword + Math.floor(sword * share));
  });
});

describe('equipping', () => {
  const stocked = () => begin(['shortsword', 'dagger', 'woodaxe', 'buckler', 'chainmail']);

  it('adds the bonuses to the character, and they reach the battle and survive a level-up', () => {
    const plain = createParty(content, ['barbarian'].concat(['paladin', 'sorceress', 'ninja']))[0]!;
    let { game } = steps(content, stocked(), { type: 'equip', character: 'red', item: 'woodaxe' }, { type: 'equip', character: 'blue', item: 'chainmail' });
    expect(hero(game, 'red').str).toBe(plain.str + item('woodaxe').bonuses.str!);
    expect(game.stash).not.toContain('woodaxe');
    game = act(easy, game, { type: 'next-wave' }).game;
    expect(runOf(game).battle!.party[0]!.str).toBe(plain.str + item('woodaxe').bonuses.str!);
    game = clearTo(easy, game, 1).game;
    const next = createParty(content, ['barbarian', 'paladin', 'sorceress', 'ninja'], 2);
    expect(hero(game, 'red').level).toBe(2);
    expect(hero(game, 'red').str).toBe(next[0]!.str + item('woodaxe').bonuses.str!);
    expect(hero(game, 'blue').maxHp).toBe(next[1]!.maxHp + item('chainmail').bonuses.maxHp!);
  });

  it('hits harder with a weapon', () => {
    const damage = (equip: boolean) => {
      let game = stocked();
      if (equip) game = act(content, game, { type: 'equip', character: 'red', item: 'woodaxe' }).game;
      const tough = structuredClone(content);
      tough.combat.roll = { min: 1.7, max: 1.7 };
      for (const a of tough.archetypes) a.curves.hp.base = 100_000;
      game = act(tough, game, { type: 'next-wave' }).game;
      const { events } = act(tough, game, { type: 'round', commands: runOf(game).battle!.party.map((p) => ({ actor: p.id, ability: 'attack', target: 'enemy-1' })) });
      return ofType(events, 'damage').find((e) => e.source === 'red')!.amount;
    };
    expect(damage(true)).toBeGreaterThan(damage(false));
  });

  it('a two-handed weapon empties the off hand, and an off-hand item puts a two-handed weapon away', () => {
    let { game } = steps(content, stocked(), { type: 'equip', character: 'red', item: 'shortsword' }, { type: 'equip', character: 'red', item: 'dagger', slot: 'offHand' });
    expect(runOf(game).equipment['red']).toMatchObject({ mainHand: 'shortsword', offHand: 'dagger' });
    game = act(content, game, { type: 'equip', character: 'red', item: 'woodaxe' }).game;
    expect(runOf(game).equipment['red']).toMatchObject({ mainHand: 'woodaxe', offHand: null });
    expect([...game.stash].sort()).toEqual(['buckler', 'chainmail', 'dagger', 'shortsword']);
    game = act(content, game, { type: 'equip', character: 'red', item: 'dagger', slot: 'offHand' }).game;
    expect(runOf(game).equipment['red']).toMatchObject({ mainHand: null, offHand: 'dagger' });
    expect(game.stash).toContain('woodaxe');
  });

  it('refuses what the class cannot use, what is not in the stash, and gear changes at the wrong time', () => {
    const game = stocked();
    expect(() => act(content, game, { type: 'equip', character: 'green', item: 'woodaxe' })).toThrow(/cannot put/);
    expect(() => act(content, game, { type: 'equip', character: 'blue', item: 'shortsword', slot: 'offHand' })).toThrow(/cannot put/);
    expect(() => act(content, game, { type: 'equip', character: 'red', item: 'bone-flute' })).toThrow(/not in the stash/);
    expect(() => act(content, game, { type: 'unequip', character: 'red', slot: 'head' })).toThrow(/nothing in/);
    const camp = clearTo(easy, act(content, game, { type: 'equip', character: 'red', item: 'woodaxe' }).game, 1).game;
    expect(runOf(camp).phase).toBe('camp');
    expect(stashOpen(runOf(camp))).toBe(false);
    expect(() => act(content, camp, { type: 'unequip', character: 'red', slot: 'mainHand' })).toThrow(/Cannot change gear/);
    expect(() => act(content, camp, { type: 'discard', item: 'shortsword' })).toThrow(/Cannot open the stash/);
  });

  it('keeps a rested party full at the start, and never heals at a Tent', () => {
    let game = act(content, stocked(), { type: 'equip', character: 'blue', item: 'chainmail' }).game;
    const full = hero(game, 'blue').maxHp, bonus = item('chainmail').bonuses.maxHp!;
    expect(hero(game, 'blue').hp).toBe(full);
    game = clearTo(easy, game, 1).game;
    runOf(game).party.forEach((m) => { m.hp = m.maxHp; });
    game = act(content, game, { type: 'pitch-tent' }).game;
    const max = hero(game, 'blue').maxHp;
    game = act(content, game, { type: 'unequip', character: 'blue', slot: 'armor' }).game;
    expect(hero(game, 'blue')).toMatchObject({ hp: max - bonus, maxHp: max - bonus });
    game = act(content, game, { type: 'equip', character: 'blue', item: 'chainmail' }).game;
    expect(hero(game, 'blue')).toMatchObject({ hp: max - bonus, maxHp: max });
  });

  it('leaves the game it was given untouched', () => {
    const game = stocked(), before = structuredClone(game);
    act(content, game, { type: 'equip', character: 'red', item: 'woodaxe' });
    expect(() => act(content, game, { type: 'equip', character: 'green', item: 'woodaxe' })).toThrow();
    expect(game).toEqual(before);
  });
});

describe('starter items', () => {
  const four = (classId: string) => [classId, 'monk', 'monk', 'monk'];
  const start = (classIds: string[], stash: string[] = []) => begin(stash, classIds);
  const worn = (game: ReturnType<typeof begin>, id = 'red') => runOf(game).equipment[id]!;
  const setOut = (game: ReturnType<typeof begin>) => act(easy, game, { type: 'next-wave' }).game;

  it.each([
    ['sorceress', 'simple-rod', 'simple-robe'], ['bishop', 'simple-rod', 'simple-robe'], ['shaman', 'simple-rod', 'simple-robe'],
    ['barbarian', 'simple-club', 'simple-tunic'], ['valkyrie', 'simple-club', 'simple-tunic'], ['monk', 'simple-club', 'simple-tunic'], ['paladin', 'simple-club', 'simple-tunic'],
    ['adventurer', 'simple-club', 'simple-tunic'], ['ninja', 'simple-knife', 'simple-tunic'], ['sylvan', 'simple-knife', 'simple-tunic'],
  ])('a %s sets out with a %s and a %s', (classId, mainHand, armor) => {
    const before = start(four(classId));
    expect(worn(before)).toEqual({ mainHand: null, offHand: null, armor: null, head: null });
    const game = setOut(before), bare = hero(before, 'red'), now = runOf(game).battle!.party[0]!, twice = find(content.classes, classId).gear?.bonusMultiplier ?? 1;
    expect(worn(game)).toEqual({ mainHand, offHand: null, armor, head: null });
    const caster = mainHand === 'simple-rod';
    expect([now.str - bare.str, now.def - bare.def, now.int - bare.int, now.mnd - bare.mnd]).toEqual(caster ? [0, 0, 1, 1] : [twice, twice, 0, 0]);
    expect(now.hp).toBe(now.maxHp);
  });

  it('fill only the slots left empty', () => {
    const game = setOut(act(content, start(four('barbarian'), ['woodaxe']), { type: 'equip', character: 'red', item: 'woodaxe' }).game);
    expect(worn(game)).toMatchObject({ mainHand: 'woodaxe', armor: 'simple-tunic' });
  });

  it('give a one-handed weapon to a caster whose off hand is full', () => {
    const game = setOut(act(content, start(four('bishop'), ['buckler']), { type: 'equip', character: 'red', item: 'buckler' }).game);
    expect(worn(game)).toMatchObject({ mainHand: 'simple-club', offHand: 'buckler' });
  });

  it('give an Adventurer its first two Skills, kept through a level-up and a save', () => {
    const game = clearTo(easy, start(four('adventurer')), 1).game;
    expect(hero(game, 'red').kit).toEqual({ skills: ['bonk', 'second-wind'], weaponStr: 2 });
    expect(decodeSave(content, encodeSave(content, game))).toEqual(game);
  });

  it('vanish when replaced, and are never dropped or offered', () => {
    let { game } = clearTo(easy, start(four('barbarian'), ['woodaxe']), 1);
    game = steps(content, game, { type: 'pitch-tent' }, { type: 'equip', character: 'red', item: 'woodaxe' }, { type: 'unequip', character: 'blue', slot: 'armor' }).game;
    expect(game.stash).toEqual([]);
    const over = act(content, game, { type: 'abandon' }).game;
    expect(over.fallen!.items).toEqual(['woodaxe']);
    for (const wave of [1, 2, 3]) expect(itemsInBand(content, wave).filter((id) => item(id).starter)).toEqual([]);
  });

  it('dress a new class when it leaves the Tavern', () => {
    let { game } = clearTo(easy, start(four('sorceress')), 15);
    game = act(content, game, { type: 'change-class', character: 'red', classId: 'paladin' }).game;
    expect(worn(game).armor).toBeNull();
    expect(worn(setOut(game)).armor).toBe('simple-tunic');
  });
});
